import { parseTimeOfDay } from '@lunalabs/time';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { DrizzleUsuallyServesRepository } from '@/modules/core/infrastructure/repositories/drizzle-usually-serves.repository';
import type { UpsertUsualSetupBlockInput } from '@/modules/scheduling/domain/contracts/infrastructure/usual-setup.repository';
import { DrizzleUsualSetupRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-usual-setup.repository';
import { buildEventTemplate } from '@/seeds/builders/planning';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';

async function seedTemplateTimeBlock(input: {
  churchId: string;
  label: string;
  order?: number;
}) {
  const built = await buildEventTemplate({
    db: schedulingTestDb,
    churchId: input.churchId,
    name: `Template for ${input.label}`,
    recurrence: { kind: 'weekly', weekdays: [0] },
    blocks: [
      {
        label: input.label,
        startTime: parseTimeOfDay({ value: '09:00' }),
        endTime: parseTimeOfDay({ value: '10:00' }),
        order: input.order ?? 1,
      },
    ],
  });
  const [block] = built.blocks;
  if (!block) throw new Error('block seed failed');
  return block;
}

/** A save as the manager runs it: Core's answer first, then the staffing. */
async function saveBlock(input: UpsertUsualSetupBlockInput) {
  await new DrizzleUsuallyServesRepository({ db: schedulingTestDb }).set({
    churchId: input.churchId,
    ministryId: input.ministryId,
    templateTimeBlockId: input.entry.sourceTemplateTimeBlockId,
    serves: input.entry.serves,
  });
  return new DrizzleUsualSetupRepository({ db: schedulingTestDb }).upsertBlock(
    input,
  );
}

describe('DrizzleUsualSetupRepository', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('listByMinistry returns [] when no profiles exist', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repo = new DrizzleUsualSetupRepository({
      db: schedulingTestDb,
    });

    const result = await repo.listByMinistry({
      churchId: ChurchId.from(seed.churchAId),
      ministryId: MinistryId.from(seed.ministryAId),
    });

    expect(result).toEqual([]);
  });

  it('upsertBlock creates an entry with an equal split and per-Shift headcounts', async () => {
    const seed = await seedSchedulingPhase3Base();
    const block = await seedTemplateTimeBlock({
      churchId: seed.churchAId,
      label: 'Welcome',
    });
    const repo = new DrizzleUsualSetupRepository({
      db: schedulingTestDb,
    });
    const churchId = ChurchId.from(seed.churchAId);
    const ministryId = MinistryId.from(seed.ministryAId);

    const headcounts = [
      {
        shiftIndex: 0,
        roleId: '55555555-5555-5555-5555-555555555551' as never,
        sectorId: '66666666-6666-6666-6666-666666666661' as never,
        peopleNeeded: 1,
      },
      {
        shiftIndex: 1,
        roleId: '55555555-5555-5555-5555-555555555551' as never,
        sectorId: '66666666-6666-6666-6666-666666666661' as never,
        peopleNeeded: 3,
      },
    ];

    const created = await saveBlock({
      churchId,
      ministryId,
      entry: {
        sourceTemplateTimeBlockId: block.id as never,
        serves: true,
        shiftSplit: { kind: 'equal', count: 2 },
        headcounts,
      },
    });

    expect(created.serves).toBe(true);
    expect(created.shiftSplit).toEqual({ kind: 'equal', count: 2 });
    expect(created.headcounts).toEqual(headcounts);

    const listed = await repo.listByMinistry({ churchId, ministryId });
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe(created.id);
  });

  it('upsertBlock replaces only its own block, keeping its identity and the other blocks', async () => {
    const seed = await seedSchedulingPhase3Base();
    const message = await seedTemplateTimeBlock({
      churchId: seed.churchAId,
      label: 'Message',
    });
    const welcome = await seedTemplateTimeBlock({
      churchId: seed.churchAId,
      label: 'Welcome',
    });
    const repo = new DrizzleUsualSetupRepository({
      db: schedulingTestDb,
    });
    const churchId = ChurchId.from(seed.churchAId);
    const ministryId = MinistryId.from(seed.ministryAId);
    const notServed = {
      serves: false,
      shiftSplit: { kind: 'equal' as const, count: 1 },
      headcounts: [],
    };

    const first = await saveBlock({
      churchId,
      ministryId,
      entry: {
        sourceTemplateTimeBlockId: message.id as never,
        serves: true,
        shiftSplit: {
          kind: 'manual',
          spans: [
            {
              label: 'First half',
              startTime: parseTimeOfDay({ value: '09:00' }),
              endTime: parseTimeOfDay({ value: '09:30' }),
            },
          ],
        },
        headcounts: [],
      },
    });
    await saveBlock({
      churchId,
      ministryId,
      entry: { sourceTemplateTimeBlockId: welcome.id as never, ...notServed },
    });
    expect(first.shiftSplit).toEqual({
      kind: 'manual',
      spans: [{ label: 'First half', startTime: '09:00', endTime: '09:30' }],
    });

    const resaved = await saveBlock({
      churchId,
      ministryId,
      entry: {
        sourceTemplateTimeBlockId: message.id as never,
        serves: true,
        shiftSplit: { kind: 'equal', count: 2 },
        headcounts: [],
      },
    });
    expect(resaved.id).toBe(first.id);

    const replaced = await saveBlock({
      churchId,
      ministryId,
      entry: { sourceTemplateTimeBlockId: message.id as never, ...notServed },
    });

    expect(replaced.shiftSplit).toEqual(notServed.shiftSplit);
    const listed = await repo.listByMinistry({ churchId, ministryId });
    expect(
      listed.map((entry) => entry.sourceTemplateTimeBlockId).sort(),
    ).toEqual([message.id, welcome.id].sort());
  });

  it('listByChurch aggregates profiles across ministries within the same church and respects church isolation', async () => {
    const seed = await seedSchedulingPhase3Base();
    const blockA = await seedTemplateTimeBlock({
      churchId: seed.churchAId,
      label: 'Block A',
    });
    const blockB = await seedTemplateTimeBlock({
      churchId: seed.churchBId,
      label: 'Block B',
    });
    const repo = new DrizzleUsualSetupRepository({
      db: schedulingTestDb,
    });

    await saveBlock({
      churchId: ChurchId.from(seed.churchAId),
      ministryId: MinistryId.from(seed.ministryAId),
      entry: {
        sourceTemplateTimeBlockId: blockA.id as never,
        serves: true,
        shiftSplit: { kind: 'equal', count: 1 },
        headcounts: [],
      },
    });
    await saveBlock({
      churchId: ChurchId.from(seed.churchBId),
      ministryId: MinistryId.from(seed.ministryBId),
      entry: {
        sourceTemplateTimeBlockId: blockB.id as never,
        serves: true,
        shiftSplit: { kind: 'equal', count: 1 },
        headcounts: [],
      },
    });

    const churchAProfiles = await repo.listByChurch({
      churchId: ChurchId.from(seed.churchAId),
    });
    const churchBProfiles = await repo.listByChurch({
      churchId: ChurchId.from(seed.churchBId),
    });

    expect(churchAProfiles).toHaveLength(1);
    expect(churchBProfiles).toHaveLength(1);
    expect(churchAProfiles[0]?.ministryId).toBe(seed.ministryAId);
    expect(churchBProfiles[0]?.ministryId).toBe(seed.ministryBId);
  });
});
