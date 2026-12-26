import { vi } from 'vitest';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-event.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { ScheduleBaseline } from '@/modules/scheduling/application/schedule-baseline';
import { SwapRequestCoverNotices } from '@/modules/scheduling/application/swap-request-cover-notices';
import type { ISchedulePublishedNotices } from '@/modules/scheduling/domain/contracts/application/schedule-published-notices';
import type { ISwapRequestCoverNotices } from '@/modules/scheduling/domain/contracts/application/swap-request-cover-notices';
import type { DbSwapRequestManagerDependencies } from '@/modules/scheduling/domain/contracts/application/swap-request-manager';
import type { SchedulingNotificationRequestSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-shift.repository';
import { DrizzleSwapRequestRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-swap-request.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';
import { buildDrizzleAssignmentLifecycle } from '@/tests/test-support/assignment-lifecycle';

export interface DrizzleSwapRequestCoverNoticesInput {
  db: AnyDrizzleDb;
  notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
}

const buildScheduleBaseline = ({
  db,
}: Pick<DrizzleSwapRequestCoverNoticesInput, 'db'>) =>
  new ScheduleBaseline({
    eventRepository: new DrizzleEventRepository({ db }),
    participationRepository: new DrizzleMinistryParticipationRepository({ db }),
    roleRepository: new DrizzleRoleRepository({ db }),
    shiftRepository: new DrizzleShiftRepository({ db }),
  });

/** The board's cover notices on Drizzle repositories, as the composition root builds them. */
export function buildDrizzleSwapRequestCoverNotices({
  db,
  notifications,
}: DrizzleSwapRequestCoverNoticesInput): ISwapRequestCoverNotices {
  return new SwapRequestCoverNotices({
    churchRepository: new DrizzleChurchRepository({ db }),
    ministryRepository: new DrizzleMinistryRepository({
      db,
      reviewAnswers: [],
    }),
    swapRequestRepository: new DrizzleSwapRequestRepository({ db }),
    volunteerRepository: new DrizzleVolunteerRepository({ db }),
    notifications,
    scheduleBaseline: buildScheduleBaseline({ db }),
  });
}

/** What the Swap request manager's cover and its undo need, on Drizzle repositories. */
export function buildDrizzleSwapRequestCoverDependencies({
  db,
  notifications,
}: DrizzleSwapRequestCoverNoticesInput): Pick<
  DbSwapRequestManagerDependencies,
  | 'assignmentLifecycle'
  | 'assignmentFactsReader'
  | 'coverNotices'
  | 'scheduleBaseline'
  | 'cycleRepo'
> {
  return {
    ...buildDrizzleAssignmentLifecycle({ db }),
    coverNotices: buildDrizzleSwapRequestCoverNotices({ db, notifications }),
    scheduleBaseline: buildScheduleBaseline({ db }),
    cycleRepo: new DrizzleCycleRepository({ db }),
  };
}

/** For manager suites on fakes, which raise no Swap requests: there is never one to cover. */
export function createSwapRequestCoverNoticesFake() {
  const fake = {
    findOpen: vi.fn<ISwapRequestCoverNotices['findOpen']>(),
    send: vi.fn<ISwapRequestCoverNotices['send']>(),
  };
  fake.findOpen.mockResolvedValue(null);
  fake.send.mockResolvedValue(undefined);
  return fake satisfies ISwapRequestCoverNotices;
}

/** For manager suites on fakes, which never publish: there is never a first late Assignment. */
export function createSchedulePublishedNoticesFake() {
  const fake = {
    send: vi.fn<ISchedulePublishedNotices['send']>(),
    sendFirstAssignment:
      vi.fn<ISchedulePublishedNotices['sendFirstAssignment']>(),
  };
  fake.send.mockResolvedValue(undefined);
  fake.sendFirstAssignment.mockResolvedValue(undefined);
  return fake satisfies ISchedulePublishedNotices;
}
