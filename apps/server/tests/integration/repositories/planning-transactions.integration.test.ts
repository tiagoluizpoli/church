import { beforeEach, describe, expect, it } from 'vitest';
import { DbCycleManager } from '@/application/db-cycle-manager';
import { DbEventTemplateManager } from '@/application/db-event-template-manager';
import { DbPlanningEventManager } from '@/application/db-planning-event-manager';
import { ChurchId } from '@/domain/branded-ids/church-id';
import { OverlappingCycleError } from '@/domain/errors/overlapping-cycle';
import { CycleEventGenerator } from '@/domain/services/planning/cycle-event-generator';
import { DrizzleActuallyServesRepository } from '@/infrastructure/repositories/drizzle-actually-serves.repository';
import { DrizzleChurchRepository } from '@/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleEventTemplateRepository } from '@/infrastructure/repositories/drizzle-event-template.repository';
import { DrizzleEventTimeBlockRepository } from '@/infrastructure/repositories/drizzle-event-time-block.repository';
import { DrizzlePlanningEventRepository } from '@/infrastructure/repositories/drizzle-planning-event.repository';
import { DrizzleTemplatePrecedenceRepository } from '@/infrastructure/repositories/drizzle-template-precedence.repository';
import { DrizzleUnitOfWork } from '@/infrastructure/repositories/drizzle-unit-of-work';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { buildDrizzleCalendarChanges } from '@/tests/test-support/calendar-changes';

function createManagers() {
  const cycleRepository = new DrizzleCycleRepository({
    db: schedulingTestDb,
  });
  const eventRepository = new DrizzlePlanningEventRepository({
    db: schedulingTestDb,
  });
  const templateRepository = new DrizzleEventTemplateRepository({
    db: schedulingTestDb,
  });
  const churchRepository = new DrizzleChurchRepository({
    db: schedulingTestDb,
  });
  const unitOfWork = new DrizzleUnitOfWork({ db: schedulingTestDb });
  const eventTimeBlockRepository = new DrizzleEventTimeBlockRepository({
    db: schedulingTestDb,
  });

  return {
    cycleManager: new DbCycleManager({
      cycleRepository,
      eventRepository,
      churchRepository,
      unitOfWork,
      actuallyServesRepository: new DrizzleActuallyServesRepository({
        db: schedulingTestDb,
      }),
      calendarChanges: buildDrizzleCalendarChanges({ db: schedulingTestDb }),
    }),
    eventManager: new DbPlanningEventManager({
      cycleEventGenerator: new CycleEventGenerator(),
      calendarChanges: buildDrizzleCalendarChanges({ db: schedulingTestDb }),
      cycleRepository,
      eventRepository,
      precedenceRepository: new DrizzleTemplatePrecedenceRepository({
        db: schedulingTestDb,
      }),
      templateRepository,
      churchRepository,
      unitOfWork,
      eventTimeBlockRepository,
    }),
    templateManager: new DbEventTemplateManager({
      templateRepository,
      precedenceRepository: new DrizzleTemplatePrecedenceRepository({
        db: schedulingTestDb,
      }),
      unitOfWork,
    }),
    eventTimeBlockRepository,
  };
}

describe('Planning transaction guarantees', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('allows exactly one concurrent overlapping cycle create to succeed', async () => {
    const seed = await seedSchedulingPhase3Base();
    const { cycleManager } = createManagers();
    const churchAId = ChurchId.from(seed.churchAId);

    const results = await Promise.allSettled([
      cycleManager.createCycle({
        churchId: churchAId,
        name: 'Concurrent A',
        startDate: new Date('2099-11-01T00:00:00.000Z'),
        endDate: new Date('2099-12-01T00:00:00.000Z'),
      }),
      cycleManager.createCycle({
        churchId: churchAId,
        name: 'Concurrent B',
        startDate: new Date('2099-11-15T00:00:00.000Z'),
        endDate: new Date('2099-12-15T00:00:00.000Z'),
      }),
    ]);

    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(rejected).toHaveLength(1);
    // Only the overlap may refuse it, never another rule such as an ended Cycle.
    expect(rejected[0]?.reason).toBeInstanceOf(OverlappingCycleError);
  });
});
