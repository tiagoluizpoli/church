import { parseInstant, setTestClock } from '@lunalabs/time';
import { beforeEach, describe, expect, it } from 'vitest';
import { DbElapsedCycleResolver } from '@/modules/core/application/db-elapsed-cycle-resolver';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import {
  createSchedulingPhase3Cycle,
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';

const cycleRepository = new DrizzleCycleRepository({ db: schedulingTestDb });
const resolver = new DbElapsedCycleResolver({
  churchRepository: new DrizzleChurchRepository({ db: schedulingTestDb }),
  cycleRepository,
});

describe('DbElapsedCycleResolver', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('marks a Cycle past once its last day is over in its Church, with no admin read', async () => {
    const seed = await seedSchedulingPhase3Base();
    const churchA = ChurchId.from(seed.churchAId);
    const churchB = ChurchId.from(seed.churchBId);
    const august = {
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-08-31T00:00:00.000Z'),
      state: 'open' as const,
    };
    // São Paulo has reached September; New York is still on 31 August.
    setTestClock({ instant: parseInstant({ value: '2026-09-01T03:30:00Z' }) });

    await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'August',
      ...august,
    });
    await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'Old draft',
      startDate: new Date('2026-07-01T00:00:00.000Z'),
      endDate: new Date('2026-07-31T00:00:00.000Z'),
    });
    await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'September',
      startDate: new Date('2026-09-01T00:00:00.000Z'),
      endDate: new Date('2026-09-30T00:00:00.000Z'),
      state: 'open',
    });
    await createSchedulingPhase3Cycle({
      churchId: seed.churchBId,
      name: 'August',
      ...august,
    });

    await resolver.resolveAll();

    const pastNames = async (churchId: ChurchId) =>
      (await cycleRepository.list({ churchId, states: ['past'] })).map(
        ({ name }) => name,
      );
    expect(await pastNames(churchA)).toEqual(['August', 'Old draft']);
    expect(await pastNames(churchB)).toEqual([]);
  });
});
