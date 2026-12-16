import { appConfig } from '@church/app-config';
import { ChurchNotifications } from '@/application/church-notifications';
import { ChurchRecipients } from '@/application/church-recipients';
import { DbAuthorityManager } from '@/application/db-authority-manager';
import { DbSwapRequestManager } from '@/application/db-swap-request-manager';
import { UndoWindows } from '@/application/undo-windows';
import type { IChurchNotifications } from '@/domain/contracts/application/church-notifications';
import type { SchedulingNotificationRequestSchemas } from '@/domain/scheduling-notification-kinds';
import { notificationRequestDataSchemas as schedulingNotificationRequestDataSchemas } from '@/domain/scheduling-notification-kinds';
import { DrizzleAuthorityActorResolver } from '@/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleSchedulingScopeResolver } from '@/infrastructure/auth/drizzle-scheduling-scope-resolver';
import { DrizzleAssignmentRepository } from '@/infrastructure/repositories/drizzle-assignment.repository';
import { DrizzleAssignmentAuditRepository } from '@/infrastructure/repositories/drizzle-assignment-audit.repository';
import { DrizzleChurchRepository } from '@/infrastructure/repositories/drizzle-church.repository';
import type { AnyDrizzleDb } from '@/infrastructure/repositories/drizzle-db.types';
import { DrizzleEventRepository } from '@/infrastructure/repositories/drizzle-event.repository';
import { DrizzleMinistryRepository } from '@/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleMinistryParticipationRepository } from '@/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleOutboxRepository } from '@/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRoleRepository } from '@/infrastructure/repositories/drizzle-role.repository';
import { DrizzleShiftRepository } from '@/infrastructure/repositories/drizzle-shift.repository';
import { DrizzleSwapRequestRepository } from '@/infrastructure/repositories/drizzle-swap-request.repository';
import { DrizzleUnitOfWork } from '@/infrastructure/repositories/drizzle-unit-of-work';
import { DrizzleVolunteerRepository } from '@/infrastructure/repositories/drizzle-volunteer.repository';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import { buildDrizzleSwapRequestCoverDependencies } from '@/tests/test-support/swap-request-cover-notices';

export interface DrizzleSwapRequestManagerInput {
  db: AnyDrizzleDb;
  /** Real outbox rows by default. */
  notifications?: IChurchNotifications<SchedulingNotificationRequestSchemas>;
}

/** The Swap request manager on Drizzle repositories, as the composition root builds it. */
export function buildDrizzleSwapRequestManager({
  db,
  notifications: given,
}: DrizzleSwapRequestManagerInput): DbSwapRequestManager {
  const eventRepo = new DrizzleEventRepository({ db });
  const ministryRepo = new DrizzleMinistryRepository({ db, reviewAnswers: [] });
  const churchRepo = new DrizzleChurchRepository({ db });
  const volunteerRepo = new DrizzleVolunteerRepository({ db });
  const outboxRepository = new DrizzleOutboxRepository({ db });
  const notifications =
    given ??
    new ChurchNotifications({
      schemas: schedulingNotificationRequestDataSchemas,
      churchIdentity: nullChurchIdentity,
      outboxRepository,
    });
  return new DbSwapRequestManager({
    swapRequestRepo: new DrizzleSwapRequestRepository({ db }),
    assignmentRepo: new DrizzleAssignmentRepository({ db }),
    participationRepo: new DrizzleMinistryParticipationRepository({ db }),
    shiftRepo: new DrizzleShiftRepository({ db }),
    eventRepo,
    ministryRepo,
    roleRepo: new DrizzleRoleRepository({ db }),
    churchRepo,
    volunteerRepo,
    recipients: new ChurchRecipients({
      churchRepository: churchRepo,
      volunteerRepository: volunteerRepo,
    }),
    notifications,
    undoWindows: new UndoWindows({ outboxRepository, config: appConfig }),
    auditRepo: new DrizzleAssignmentAuditRepository({ db }),
    ...buildDrizzleSwapRequestCoverDependencies({ db, notifications }),
    authorityManager: new DbAuthorityManager({
      actorRepository: new DrizzleAuthorityActorResolver({ db }),
      scopeRepository: new DrizzleSchedulingScopeResolver({ db }),
      ministryRepository: ministryRepo,
    }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    config: appConfig,
  });
}
