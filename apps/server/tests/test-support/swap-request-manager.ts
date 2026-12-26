import { appConfig } from '@church/app-config';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { permissionCatalog } from '@/main/di/permission-catalog';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { ChurchRecipients } from '@/modules/core/application/church-recipients';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { UndoWindows } from '@/modules/core/application/undo-windows';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleSchedulingScopeResolver } from '@/modules/core/infrastructure/auth/drizzle-scheduling-scope-resolver';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-event.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { DbSwapRequestManager } from '@/modules/scheduling/application/db-swap-request-manager';
import type { SchedulingNotificationRequestSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { schedulingNotificationRequestDataSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { DrizzleAssignmentRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment.repository';
import { DrizzleAssignmentAuditRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment-audit.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-shift.repository';
import { DrizzleSwapRequestRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-swap-request.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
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
      namedFields: notificationNamedFields,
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
      permissionCatalog,
      actorRepository: new DrizzleAuthorityActorResolver({ db }),
      scopeRepository: new DrizzleSchedulingScopeResolver({ db }),
      ministryRepository: ministryRepo,
    }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    config: appConfig,
  });
}
