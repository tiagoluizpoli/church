import { ministrySchedulingSettings } from '@church/db';
import { inArray } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { buildMinistry } from '@/seeds/builders/ministry';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { buildDrizzleServedModules } from '@/tests/test-support/served-modules';
import { countStatementsOf } from '@/tests/test-support/statement-count';

const [scheduling] = buildDrizzleServedModules({ db: schedulingTestDb });
const unitOfWork = new DrizzleUnitOfWork({ db: schedulingTestDb });
const STOP_ASKED_AT = new Date('2026-01-01T00:00:00Z');
const SMALL_LIST = 2;
const LARGE_LIST = 12;

interface BuiltMinistry {
  id: MinistryId;
  serving: boolean;
}

interface BuildMinistriesInput {
  churchId: string;
  count: number;
  first: number;
}

/** Ministries whose ids follow their position; every third one has had its stop asked for. */
async function buildMinistries({
  churchId,
  count,
  first,
}: BuildMinistriesInput) {
  const built: BuiltMinistry[] = [];
  for (let position = first; position < first + count; position++) {
    const serving = position % 3 !== 0;
    const ministry = await buildMinistry({
      db: schedulingTestDb,
      churchId,
      id: `44444444-4444-4444-8444-${String(position).padStart(12, '0')}`,
      name: `Ministry ${position}`,
      schedulingStopRequestedAt: serving ? undefined : STOP_ASKED_AT,
    });
    built.push({ id: MinistryId.from(ministry.id), serving });
  }
  return built;
}

interface ListServingInput {
  churchId: ChurchId;
  ministryIds: MinistryId[];
}

function countListServing({ churchId, ministryIds }: ListServingInput) {
  if (!scheduling) throw new Error('Scheduling is a served Module');
  return unitOfWork.run((tx) =>
    countStatementsOf({
      work: () =>
        scheduling.listServingMinistries({ churchId, ministryIds, tx }),
    }),
  );
}

describe('SchedulingServedModule.listServingMinistries', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('answers the serving Ministries of a short and a long list in one statement each', async () => {
    const { churchAId, churchBId } = await seedSchedulingPhase3Base();
    const churchId = ChurchId.from(churchAId);
    const small = await buildMinistries({
      churchId: churchAId,
      count: SMALL_LIST,
      first: 2,
    });
    const large = await buildMinistries({
      churchId: churchAId,
      count: LARGE_LIST,
      first: 10,
    });
    const [foreign] = await buildMinistries({
      churchId: churchBId,
      count: 1,
      first: 1,
    });
    if (!foreign) throw new Error('A Ministry of the other Church');
    const servingOf = (list: BuiltMinistry[]) =>
      list.filter(({ serving }) => serving).map(({ id }) => id);

    const shortAnswer = await countListServing({
      churchId,
      ministryIds: small.map(({ id }) => id),
    });
    const longAnswer = await countListServing({
      churchId,
      ministryIds: [...large.map(({ id }) => id), foreign.id],
    });

    expect(shortAnswer).toEqual({ result: servingOf(small), statements: 1 });
    expect(longAnswer).toEqual({ result: servingOf(large), statements: 1 });
    expect(servingOf(large)).toHaveLength(8);
  });

  it("answers a Ministry without its settings row as serving, never another Church's or an unknown id", async () => {
    const { churchAId, churchBId } = await seedSchedulingPhase3Base();
    const own = await buildMinistries({
      churchId: churchAId,
      count: 3,
      first: 20,
    });
    const foreign = await buildMinistries({
      churchId: churchBId,
      count: 2,
      first: 30,
    });
    const ownIds = own.map(({ id }) => id);
    const foreignIds = foreign.map(({ id }) => id);
    await schedulingTestDb
      .delete(ministrySchedulingSettings)
      .where(
        inArray(ministrySchedulingSettings.ministryId, [
          ...ownIds,
          ...foreignIds,
        ]),
      );
    const unknownId = MinistryId.from('44444444-4444-4444-8444-0000000000ff');

    const answer = await countListServing({
      churchId: ChurchId.from(churchAId),
      ministryIds: [...ownIds, ...foreignIds, unknownId],
    });

    expect(answer).toEqual({ result: ownIds, statements: 1 });
  });
});

describe('SchedulingServedModule.listWorkingMinutes', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it("answers each given Ministry's Prep and Wrap-up in one statement, and nothing for one without a row or of another Church", async () => {
    if (!scheduling) throw new Error('Scheduling is a served Module');
    const { churchAId, churchBId } = await seedSchedulingPhase3Base();
    const own = await buildMinistries({
      churchId: churchAId,
      count: 3,
      first: 20,
    });
    const [foreign] = await buildMinistries({
      churchId: churchBId,
      count: 1,
      first: 30,
    });
    const [first, second, withoutRow] = own.map(({ id }) => id);
    if (!first || !second || !withoutRow || !foreign) {
      throw new Error('Four Ministries');
    }
    await schedulingTestDb
      .update(ministrySchedulingSettings)
      .set({ prepMinutes: 45, wrapUpMinutes: 10 })
      .where(inArray(ministrySchedulingSettings.ministryId, [first]));
    await schedulingTestDb
      .delete(ministrySchedulingSettings)
      .where(inArray(ministrySchedulingSettings.ministryId, [withoutRow]));

    const answer = await unitOfWork.run((tx) =>
      countStatementsOf({
        work: () =>
          scheduling.listWorkingMinutes({
            churchId: ChurchId.from(churchAId),
            ministryIds: [withoutRow, second, first, foreign.id],
            tx,
          }),
      }),
    );

    expect(answer).toEqual({
      result: [
        { ministryId: first, prepMinutes: 45, wrapUpMinutes: 10 },
        { ministryId: second, prepMinutes: 0, wrapUpMinutes: 0 },
      ],
      statements: 1,
    });
  });
});
