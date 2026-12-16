import { ChurchNotifications } from '@/application/church-notifications';
import { ChurchRecipients } from '@/application/church-recipients';
import { SchedulingCalendarChange } from '@/application/scheduling-calendar-change';
import { UsualSetupStaffingSeeder } from '@/application/usual-setup-staffing-seeder';
import type { IAssignmentLifecycle } from '@/domain/contracts/application/assignment-lifecycle';
import type { ICalendarChange } from '@/domain/contracts/application/calendar-change';
import type { IChurchNotifications } from '@/domain/contracts/application/church-notifications';
import type { SchedulingNotificationRequestSchemas } from '@/domain/scheduling-notification-kinds';
import { notificationRequestDataSchemas as schedulingNotificationRequestDataSchemas } from '@/domain/scheduling-notification-kinds';
import { ProfileSeeder } from '@/domain/services/church-identity/profile-seeder';
import { DrizzleActuallyServesRepository } from '@/infrastructure/repositories/drizzle-actually-serves.repository';
import { DrizzleAssignmentRepository } from '@/infrastructure/repositories/drizzle-assignment.repository';
import { DrizzleChurchRepository } from '@/infrastructure/repositories/drizzle-church.repository';
import type { AnyDrizzleDb } from '@/infrastructure/repositories/drizzle-db.types';
import { DrizzleMinistryRepository } from '@/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleMinistryParticipationRepository } from '@/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { DrizzleOutboxRepository } from '@/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleShiftRepository } from '@/infrastructure/repositories/drizzle-shift.repository';
import { DrizzleUnavailableShiftRepository } from '@/infrastructure/repositories/drizzle-unavailable-shift.repository';
import { DrizzleUsualSetupRepository } from '@/infrastructure/repositories/drizzle-usual-setup.repository';
import { DrizzleVolunteerRepository } from '@/infrastructure/repositories/drizzle-volunteer.repository';
import { buildDrizzleAssignmentLifecycle } from '@/tests/test-support/assignment-lifecycle';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';

export interface BuildDrizzleCalendarChangesInput {
  db: AnyDrizzleDb;
  /** Omitted: notices go to the outbox, as the composition root sends them. */
  notifications?: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  /** Omitted: the Drizzle lifecycle the composition root builds. */
  assignmentLifecycle?: IAssignmentLifecycle;
}

/** The calendar change answers the composition root injects, built the same way for tests. */
export function buildDrizzleCalendarChanges({
  db,
  notifications = new ChurchNotifications({
    schemas: schedulingNotificationRequestDataSchemas,
    churchIdentity: nullChurchIdentity,
    outboxRepository: new DrizzleOutboxRepository({ db }),
  }),
  assignmentLifecycle = buildDrizzleAssignmentLifecycle({
    db,
  }).assignmentLifecycle,
}: BuildDrizzleCalendarChangesInput): ICalendarChange[] {
  const participationRepository = new DrizzleMinistryParticipationRepository({
    db,
  });
  const churchRepository = new DrizzleChurchRepository({ db });
  const volunteerRepository = new DrizzleVolunteerRepository({ db });
  const shiftRepository = new DrizzleShiftRepository({ db });
  return [
    new SchedulingCalendarChange({
      participationRepository,
      staffingSeeder: new UsualSetupStaffingSeeder({
        profileSeeder: new ProfileSeeder(),
        participationRepository,
        actuallyServesRepository: new DrizzleActuallyServesRepository({ db }),
        shiftRepository,
        usualSetupRepository: new DrizzleUsualSetupRepository({ db }),
        ministryRepository: new DrizzleMinistryRepository({
          db,
          reviewAnswers: [],
        }),
        ministrySchedulingSettingsRepository:
          new DrizzleMinistrySchedulingSettingsRepository({ db }),
      }),
      volunteerRepository,
      notifications,
      shiftRepository,
      churchRepository,
      recipients: new ChurchRecipients({
        churchRepository,
        volunteerRepository,
      }),
      assignmentRepository: new DrizzleAssignmentRepository({ db }),
      unavailableShiftRepository: new DrizzleUnavailableShiftRepository({ db }),
      assignmentLifecycle,
    }),
  ];
}
