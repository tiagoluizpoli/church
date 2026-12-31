import { notificationNamedFields } from '@/main/di/notification-kinds';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { ChurchRecipients } from '@/modules/core/application/church-recipients';
import type { ICalendarChange } from '@/modules/core/domain/contracts/application/calendar-change';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import { DrizzleActuallyServesRepository } from '@/modules/core/infrastructure/repositories/drizzle-actually-serves.repository';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { SchedulingCalendarChange } from '@/modules/scheduling/application/scheduling-calendar-change';
import { UsualSetupStaffingSeeder } from '@/modules/scheduling/application/usual-setup-staffing-seeder';
import type { IAssignmentLifecycle } from '@/modules/scheduling/domain/contracts/application/assignment-lifecycle';
import type { SchedulingNotificationRequestSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { schedulingNotificationRequestDataSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { ProfileSeeder } from '@/modules/scheduling/domain/services/church-identity/profile-seeder';
import { DrizzleAssignmentRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { DrizzleShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-shift.repository';
import { DrizzleUnavailableShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-unavailable-shift.repository';
import { DrizzleUsualSetupRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-usual-setup.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';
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
    namedFields: notificationNamedFields,
  }),
  assignmentLifecycle = buildDrizzleAssignmentLifecycle({
    db,
  }).assignmentLifecycle,
}: BuildDrizzleCalendarChangesInput): ICalendarChange[] {
  const participationRepository = new DrizzleMinistryParticipationRepository({
    db,
  });
  const ministrySchedulingSettingsRepository =
    new DrizzleMinistrySchedulingSettingsRepository({ db });
  const churchRepository = new DrizzleChurchRepository({ db });
  const volunteerRepository = new DrizzleVolunteerRepository({ db });
  const shiftRepository = new DrizzleShiftRepository({ db });
  return [
    new SchedulingCalendarChange({
      participationRepository,
      ministrySchedulingSettingsRepository,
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
        ministrySchedulingSettingsRepository,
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
      churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
    }),
  ];
}
