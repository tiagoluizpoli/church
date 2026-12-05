import { vi } from 'vitest';
import { ScheduleBaseline } from '@/application/schedule-baseline';
import { SwapRequestCoverNotices } from '@/application/swap-request-cover-notices';
import type { IChurchNotifications } from '@/domain/contracts/application/church-notifications';
import type { ISwapRequestCoverNotices } from '@/domain/contracts/application/swap-request-cover-notices';
import { DrizzleChurchRepository } from '@/infrastructure/repositories/drizzle-church.repository';
import type { AnyDrizzleDb } from '@/infrastructure/repositories/drizzle-db.types';
import { DrizzleEventRepository } from '@/infrastructure/repositories/drizzle-event.repository';
import { DrizzleMinistryRepository } from '@/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleMinistryParticipationRepository } from '@/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleRoleRepository } from '@/infrastructure/repositories/drizzle-role.repository';
import { DrizzleShiftRepository } from '@/infrastructure/repositories/drizzle-shift.repository';
import { DrizzleSwapRequestRepository } from '@/infrastructure/repositories/drizzle-swap-request.repository';
import { DrizzleVolunteerRepository } from '@/infrastructure/repositories/drizzle-volunteer.repository';

export interface DrizzleSwapRequestCoverNoticesInput {
  db: AnyDrizzleDb;
  notifications: IChurchNotifications;
}

/** The board's cover notices on Drizzle repositories, as the composition root builds them. */
export function buildDrizzleSwapRequestCoverNotices({
  db,
  notifications,
}: DrizzleSwapRequestCoverNoticesInput): ISwapRequestCoverNotices {
  const participationRepository = new DrizzleMinistryParticipationRepository({
    db,
  });
  return new SwapRequestCoverNotices({
    churchRepository: new DrizzleChurchRepository({ db }),
    ministryRepository: new DrizzleMinistryRepository({ db }),
    swapRequestRepository: new DrizzleSwapRequestRepository({ db }),
    volunteerRepository: new DrizzleVolunteerRepository({ db }),
    notifications,
    scheduleBaseline: new ScheduleBaseline({
      eventRepository: new DrizzleEventRepository({ db }),
      participationRepository,
      roleRepository: new DrizzleRoleRepository({ db }),
      shiftRepository: new DrizzleShiftRepository({ db }),
    }),
  });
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
