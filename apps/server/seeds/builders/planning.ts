import {
  eventTemplate,
  type ShiftSplitSpec,
  templateTimeBlock,
  type UsualSetupHeadcount,
  usuallyServes,
  usualSetup,
} from '@church/db';
import type { TimeOfDay } from '@lunalabs/time';
import type { SeedWriter } from '../recipe';
import { requireInsertedRow } from './require-inserted-row';
import type { Recurrence } from '@/modules/core/domain/recurrence';

/**
 * Direct-state builders for the standing planning rules a ChurchAdmin and
 * Ministry leaders configure once: EventTemplates with their TemplateTimeBlocks, and
 * UsualSetups bound to those blocks.
 */

export type SeededEventTemplate = typeof eventTemplate.$inferSelect;
export type SeededTemplateTimeBlock = typeof templateTimeBlock.$inferSelect;

export interface SeedTemplateTimeBlock {
  id?: string;
  label: string;
  startTime: TimeOfDay;
  endTime: TimeOfDay;
  /** Position in the template; defaults to the block's index. */
  order?: number;
  isPublic?: boolean;
  place?: string;
  placeAddressId?: string;
}

export interface BuildEventTemplateInput {
  db: SeedWriter;
  churchId: string;
  id?: string;
  name: string;
  recurrence: Recurrence;
  /** In order; a block without an explicit `order` takes its position. */
  blocks: readonly SeedTemplateTimeBlock[];
}

export interface SeededEventTemplateWithBlocks {
  template: SeededEventTemplate;
  blocks: SeededTemplateTimeBlock[];
}

export async function buildEventTemplate({
  db,
  churchId,
  id,
  name,
  recurrence,
  blocks,
}: BuildEventTemplateInput): Promise<SeededEventTemplateWithBlocks> {
  const template = requireInsertedRow({
    rows: await db
      .insert(eventTemplate)
      .values({ id, churchId, name, recurrence })
      .returning(),
    description: `Event Template ${name}`,
  });

  const seededBlocks =
    blocks.length === 0
      ? []
      : await db
          .insert(templateTimeBlock)
          .values(
            blocks.map((block, index) => ({
              id: block.id,
              churchId,
              templateId: template.id,
              label: block.label,
              startTime: block.startTime,
              endTime: block.endTime,
              order: block.order ?? index,
              isPublic: block.isPublic,
              place: block.place,
              placeAddressId: block.placeAddressId,
            })),
          )
          .returning();

  return { template, blocks: seededBlocks };
}

export interface BuildUsualSetupInput {
  db: SeedWriter;
  churchId: string;
  ministryId: string;
  sourceTemplateTimeBlockId: string;
  /** The staffing row's id; a block not served writes none. */
  id: string;
  serves: boolean;
  shiftSplit: ShiftSplitSpec;
  headcounts: UsualSetupHeadcount[];
}

/**
 * One Ministry's standing rule for one TemplateTimeBlock: Core's answer, and
 * the staffing only where it serves.
 */
export async function buildUsualSetup({
  db,
  churchId,
  ministryId,
  sourceTemplateTimeBlockId,
  id,
  serves,
  shiftSplit,
  headcounts,
}: BuildUsualSetupInput): Promise<void> {
  requireInsertedRow({
    rows: await db
      .insert(usuallyServes)
      .values({
        churchId,
        ministryId,
        templateTimeBlockId: sourceTemplateTimeBlockId,
        serves,
      })
      .returning(),
    description: `Usual serves answer ${id}`,
  });
  if (!serves) return;
  requireInsertedRow({
    rows: await db
      .insert(usualSetup)
      .values({
        id,
        churchId,
        ministryId,
        sourceTemplateTimeBlockId,
        shiftSplit,
        headcounts,
      })
      .returning(),
    description: `Usual Setup ${id}`,
  });
}
