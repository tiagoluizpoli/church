import { templatePrecedence } from '@church/db';
import { parseTimeOfDay } from '@lunalabs/time';
import type { ChurchAddressBlueprint } from '../blueprints/directory/types';
import type {
  GatheringBlockKey,
  GatheringsBlueprint,
  StaffingNeed,
} from '../blueprints/gatherings';
import { churchAddressSeedId } from '../builders/church';
import { deriveSeedId } from '../builders/derived-id';
import { buildEventTemplate, buildUsualSetup } from '../builders/planning';
import type { SeedWriter } from '../recipe';
import type { EventTemplateId } from '@/modules/core/domain/branded-ids/event-template-id';
import { toStoredPrecedence } from '@/modules/core/domain/template-precedence';

/** The ids one seeded Ministry exposes to the planning data built on it. */
export interface SeededMinistryStructure {
  ministryId: string;
  roleIdByName: Map<string, string>;
  sectorIdByName: Map<string, string>;
}

export interface SeededTemplateTimeBlock {
  key: GatheringBlockKey;
  id: string;
  templateId: string;
  templateName: string;
  label: string;
  placeAddressId?: string;
}

export interface SeededGatherings {
  blocks: readonly SeededTemplateTimeBlock[];
}

export interface StaffingNeedIds {
  roleId: string;
  sectorId: string;
}

export interface ResolveStaffingNeedInput {
  ministry: SeededMinistryStructure;
  ministryName: string;
  need: StaffingNeed;
}

/** A blueprint need's Role and Sector as ids; an unknown name fails the load. */
export function resolveStaffingNeed({
  ministry,
  ministryName,
  need,
}: ResolveStaffingNeedInput): StaffingNeedIds {
  const roleId = ministry.roleIdByName.get(need.role);
  if (!roleId) {
    throw new Error(`${ministryName} has no Role ${need.role}.`);
  }
  const sectorId = ministry.sectorIdByName.get(need.sector);
  if (!sectorId) {
    throw new Error(`${ministryName} has no Sector ${need.sector}.`);
  }
  return { roleId, sectorId };
}

export interface RequireMinistryInput {
  ministries: Map<string, SeededMinistryStructure>;
  name: string;
}

export function requireMinistry({
  ministries,
  name,
}: RequireMinistryInput): SeededMinistryStructure {
  const seeded = ministries.get(name);
  if (!seeded) {
    throw new Error(`The gatherings blueprint names unknown Ministry ${name}.`);
  }
  return seeded;
}

export interface LoadGatheringsInput {
  db: SeedWriter;
  churchId: string;
  blueprint: GatheringsBlueprint;
  ministries: Map<string, SeededMinistryStructure>;
  /** The Church's addresses, which a block names by label as its place. */
  addresses: readonly ChurchAddressBlueprint[];
}

/**
 * The Church's standing planning rules: its EventTemplates and every
 * Ministry's usual setup for each of their TemplateTimeBlocks.
 */
export async function loadGatherings({
  db,
  churchId,
  blueprint,
  ministries,
  addresses,
}: LoadGatheringsInput): Promise<SeededGatherings> {
  const addressIdOf = (label: string | undefined) => {
    if (label === undefined) return undefined;
    const position = addresses.findIndex((address) => address.label === label);
    if (position < 0) throw new Error(`Church Address ${label} is not seeded.`);
    return churchAddressSeedId({ churchId, position });
  };
  const blocks: SeededTemplateTimeBlock[] = [];
  for (const templateBlueprint of blueprint.templates) {
    const templateId = deriveSeedId({
      kind: 'event-template',
      parentIds: [churchId, templateBlueprint.name],
    });
    const templateTemplateTimeBlocks = templateBlueprint.blocks.map(
      (block) => ({
        ...block,
        id: deriveSeedId({
          kind: 'template-time-block',
          parentIds: [templateId, block.key],
        }),
        placeAddressId: addressIdOf(block.placeAddress),
      }),
    );
    await buildEventTemplate({
      db,
      churchId,
      id: templateId,
      name: templateBlueprint.name,
      recurrence: templateBlueprint.recurrence,
      blocks: templateTemplateTimeBlocks.map((block) => ({
        id: block.id,
        label: block.label,
        startTime: parseTimeOfDay({ value: block.startTime }),
        endTime: parseTimeOfDay({ value: block.endTime }),
        isPublic: block.isPublic,
        place: block.place,
        placeAddressId: block.placeAddressId,
      })),
    });
    blocks.push(
      ...templateTemplateTimeBlocks.map((block) => ({
        key: block.key,
        id: block.id,
        templateId,
        templateName: templateBlueprint.name,
        label: block.label,
        placeAddressId: block.placeAddressId,
      })),
    );
  }

  for (const { winner, loser } of blueprint.precedences) {
    const stored = toStoredPrecedence({
      templateId: deriveSeedId({
        kind: 'event-template',
        parentIds: [churchId, winner],
      }) as EventTemplateId,
      otherTemplateId: deriveSeedId({
        kind: 'event-template',
        parentIds: [churchId, loser],
      }) as EventTemplateId,
      answer: 'thisWins',
    });
    await db.insert(templatePrecedence).values({
      id: deriveSeedId({
        kind: 'template-precedence',
        parentIds: [churchId, winner, loser],
      }),
      churchId,
      ...stored,
    });
  }

  for (const rule of blueprint.servingRules) {
    const ministry = requireMinistry({ ministries, name: rule.ministry.name });
    for (const block of blocks) {
      const needs = rule.blocks[block.key];
      await buildUsualSetup({
        db,
        churchId,
        ministryId: ministry.ministryId,
        sourceTemplateTimeBlockId: block.id,
        id: deriveSeedId({
          kind: 'usual-setup',
          parentIds: [ministry.ministryId, block.id],
        }),
        serves: needs !== null,
        shiftSplit: { kind: 'equal', count: 1 },
        headcounts: (needs ?? []).map((need) => ({
          shiftIndex: 0,
          ...resolveStaffingNeed({
            ministry,
            ministryName: rule.ministry.name,
            need,
          }),
          peopleNeeded: need.peopleNeeded,
        })),
      });
    }
  }

  return { blocks };
}
