import { appConfig } from '@church/app-config';
import { parseInstant } from '@lunalabs/time';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DbAvailabilityCheckManager } from '@/modules/scheduling/application/db-availability-check-manager';
import type { SchedulingNotificationRequestSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { DrizzleAvailabilityCheckRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-availability-check.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { buildSector } from '@/seeds/builders/ministry';
import {
  buildCycle,
  buildEvent,
  buildEventTimeBlock,
  buildMinistryParticipation,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import type { SeedWriter } from '@/seeds/recipe';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { buildDrizzleAvailabilityOpener } from '@/tests/test-support/availability-opener';

export interface BuildAvailabilityCheckManagerInput {
  db: AnyDrizzleDb;
  notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
}

/** The real availability check manager (Ask, Remind, answers list), wired as the root does. */
export function buildAvailabilityCheckManager({
  db,
  notifications,
}: BuildAvailabilityCheckManagerInput): DbAvailabilityCheckManager {
  return new DbAvailabilityCheckManager({
    participationRepository: new DrizzleMinistryParticipationRepository({ db }),
    availabilityCheckRepository: new DrizzleAvailabilityCheckRepository({ db }),
    cycleRepository: new DrizzleCycleRepository({ db }),
    ministryRepository: new DrizzleMinistryRepository({
      db,
      reviewAnswers: [],
    }),
    churchRepository: new DrizzleChurchRepository({ db }),
    availabilityOpener: buildDrizzleAvailabilityOpener({ db }),
    notifications,
    unitOfWork: new DrizzleUnitOfWork({ db }),
    config: appConfig,
  });
}

export interface SeedAskableScheduleInput {
  db: SeedWriter;
  churchId: string;
  ministryId: string;
  /** The Role the one Shift needs. */
  roleId: string;
  /** A User of the Church who joins the Ministry holding the Role, so Ask has someone to ask. */
  holderUserId: string;
}

/**
 * An Open March 2027 Cycle whose one Event has the Ministry preparing a
 * Schedule with one Shift needing `roleId`, and one Volunteer holding it:
 * ready to be asked.
 */
export async function seedAskableSchedule({
  db,
  churchId,
  ministryId,
  roleId,
  holderUserId,
}: SeedAskableScheduleInput) {
  const holder = await buildVolunteer({ db, churchId, userId: holderUserId });
  await buildMinistryMembership({
    db,
    churchId,
    volunteerId: holder.id,
    ministryId,
    ministryAccessLevel: 'volunteer',
    roleIds: [roleId],
    teams: [],
  });
  const at = (value: string) => parseInstant({ value });
  const cycle = await buildCycle({
    db,
    churchId,
    name: 'Março',
    startDate: '2027-03-01' as never,
    endDate: '2027-03-28' as never,
    state: 'open',
  });
  const event = await buildEvent({
    db,
    churchId,
    cycleId: cycle.id,
    title: 'Culto Março',
    start: at('2027-03-07T09:00:00.000Z'),
    end: at('2027-03-07T11:00:00.000Z'),
    status: 'scheduled',
  });
  const block = await buildEventTimeBlock({
    db,
    churchId,
    eventId: event.id,
    start: at('2027-03-07T09:00:00.000Z'),
    end: at('2027-03-07T11:00:00.000Z'),
  });
  const participation = await buildMinistryParticipation({
    db,
    churchId,
    ministryId,
    eventId: event.id,
    state: 'preparing',
    eventTimeBlockIds: [block.id],
  });
  const sector = await buildSector({
    db,
    churchId,
    ministryId,
    name: 'Março',
  });
  const shift = await buildShift({
    db,
    churchId,
    participationId: participation.id,
    eventTimeBlockId: block.id,
    start: at('2027-03-07T09:00:00.000Z'),
    end: at('2027-03-07T11:00:00.000Z'),
  });
  const requirement = await buildShiftRequirement({
    db,
    churchId,
    participationId: participation.id,
    shiftId: shift.id,
    roleId,
    sectorId: sector.id,
    peopleNeeded: 1,
  });
  return { cycle, participation, shift, requirement, holder };
}
