import { type AppConfig, appConfig } from '@church/app-config';
import { buildChurchNotifier } from '@/main/di/build-church-notifier';
import { buildNotificationKinds } from '@/main/di/build-notification-kinds';
import {
  inboxKinds,
  notificationNamedFields,
} from '@/main/di/notification-kinds';
import { permissionCatalog } from '@/main/di/permission-catalog';
import { DrizzleBillNoticeRepository } from '@/modules/billing/infrastructure/repositories/drizzle-bill-notice.repository';
import { DrizzleBillingAudienceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-audience.repository';
import { DrizzleChargeRepository } from '@/modules/billing/infrastructure/repositories/drizzle-charge.repository';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbChurchIdentitySnapshotter } from '@/modules/core/application/db-church-identity-snapshotter';
import { DbMinistryInvitationManager } from '@/modules/core/application/db-ministry-invitation-manager';
import type {
  ChurchNotifier,
  OutboxKindRegistry,
} from '@/modules/core/domain/contracts/application/church-notifier';
import type { EmailSender } from '@/modules/core/domain/contracts/infrastructure/email-sender';
import type { NotificationRepository } from '@/modules/core/domain/contracts/infrastructure/notification.repository';
import { coreNotificationRequestDataSchemas } from '@/modules/core/domain/notification-kinds';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleSchedulingScopeResolver } from '@/modules/core/infrastructure/auth/drizzle-scheduling-scope-resolver';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleMinistryInvitationRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-invitation.repository';
import { DrizzleMinistryMembershipRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-membership.repository';
import { DrizzleNotificationRepository } from '@/modules/core/infrastructure/repositories/drizzle-notification.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleOwnershipTransferRepository } from '@/modules/core/infrastructure/repositories/drizzle-ownership-transfer.repository';
import { DrizzlePlanningEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-planning-event.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { DrizzleVolunteerTransferRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer-transfer.repository';
import { SchedulingNotificationFacts } from '@/modules/scheduling/application/scheduling-notification-facts';
import { schedulingNotificationRequestDataSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { DrizzleAvailabilityCheckRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-availability-check.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { DrizzleSwapRequestRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-swap-request.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { buildBillingStanding } from '@/tests/test-support/billing-standing';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';

export interface MinistryInvitationTestHarnessOptions {
  db: AnyDrizzleDb;
  /** Overrides central policy (lifetimes, resend limits) for the managers. */
  config?: AppConfig;
}

interface BuildKindsInput {
  emailSender: EmailSender;
  config?: AppConfig;
}

interface BuildNotifierInput {
  emailSender: EmailSender;
  config?: AppConfig;
  /** Replaces the inbox sink's repository, e.g. to inject a failure. */
  inboxRepository?: NotificationRepository;
}

/**
 * Wires the real Drizzle repositories, authority manager and minting manager
 * used by every Ministry Invitation / outbox integration test — extracted so
 * new suites in this area (the outbox worker's tests, next) don't repeat it.
 */
export function createMinistryInvitationTestHarness({
  db,
  config: harnessConfig = appConfig,
}: MinistryInvitationTestHarnessOptions) {
  const ministryInvitationRepository = new DrizzleMinistryInvitationRepository({
    db,
    config: harnessConfig,
  });
  const roleRepository = new DrizzleRoleRepository({ db });
  const membershipRepository = new DrizzleMinistryMembershipRepository({ db });
  const ministryRepository = new DrizzleMinistryRepository({
    db,
    reviewAnswers: [],
  });
  const churchRepository = new DrizzleChurchRepository({ db });
  const churchAccessRepository = new DrizzleChurchAccessRepository({ db });
  const outboxRepository = new DrizzleOutboxRepository({ db });
  const volunteerRepository = new DrizzleVolunteerRepository({ db });
  const volunteerTransferRepository = new DrizzleVolunteerTransferRepository({
    db,
  });
  const authorityManager = new DbAuthorityManager({
    actorRepository: new DrizzleAuthorityActorResolver({ db }),
    scopeRepository: new DrizzleSchedulingScopeResolver({ db }),
    ministryRepository: ministryRepository,
    // Every Module's permissions, as the app has them: Billing's notices ask.
    permissionCatalog,
  });
  const unitOfWork = new DrizzleUnitOfWork({ db });
  const notificationRepository = new DrizzleNotificationRepository({
    db,
    inboxKinds,
  });
  const churchIdentity = new DbChurchIdentitySnapshotter({
    churchRepository,
    objectStorage: new InMemoryObjectStorage(),
  });
  const notifications = new ChurchNotifications({
    schemas: coreNotificationRequestDataSchemas,
    outboxRepository,
    churchIdentity,
    namedFields: notificationNamedFields,
  });
  const schedulingNotifications = new ChurchNotifications({
    schemas: schedulingNotificationRequestDataSchemas,
    outboxRepository,
    churchIdentity,
    namedFields: notificationNamedFields,
  });
  const schedulingFacts = new SchedulingNotificationFacts({
    authorityManager,
    churchRepository,
    ministryRepository,
    cycleRepository: new DrizzleCycleRepository({ db }),
    eventRepository: new DrizzlePlanningEventRepository({ db }),
    availabilityCheckRepository: new DrizzleAvailabilityCheckRepository({ db }),
    participationRepository: new DrizzleMinistryParticipationRepository({ db }),
    swapRequestRepository: new DrizzleSwapRequestRepository({ db }),
    ministrySchedulingSettingsRepository:
      new DrizzleMinistrySchedulingSettingsRepository({ db }),
    webBaseUrl: 'https://app.test',
  });
  const manager = new DbMinistryInvitationManager({
    churchIdentity,
    repo: ministryInvitationRepository,
    roleRepository,
    ministryRepository,
    churchAccessRepository,
    authorityManager,
    unitOfWork,
    notifications,
    config: harnessConfig,
  });

  /** Every Module's notification kinds over these repositories. */
  function buildKinds({
    emailSender,
    config = harnessConfig,
  }: BuildKindsInput): OutboxKindRegistry {
    return buildNotificationKinds({
      config,
      authorityManager,
      churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
      billingAudienceRepository: new DrizzleBillingAudienceRepository({ db }),
      platformSettingsRepository: new DrizzleRuntimeConfigurationRepository({
        db,
      }),
      billingStanding: buildBillingStanding(),
      chargeRepository: new DrizzleChargeRepository({ db }),
      billNoticeRepository: new DrizzleBillNoticeRepository({ db }),
      invitationRepository: ministryInvitationRepository,
      churchRepository,
      ministryRepository,
      roleRepository,
      membershipRepository,
      volunteerTransferRepository,
      ownershipTransferRepository: new DrizzleOwnershipTransferRepository({
        db,
      }),
      schedulingFacts,
      emailPreparer: emailSender,
      webBaseUrl: 'https://app.test',
    });
  }

  /** The registered email + inbox sinks over these repositories. */
  function buildNotifier({
    emailSender,
    config = harnessConfig,
    inboxRepository = notificationRepository,
  }: BuildNotifierInput): ChurchNotifier {
    return buildChurchNotifier({
      config,
      churchRepository,
      notificationRepository: inboxRepository,
      outboxRepository,
      emailSender,
      unitOfWork,
      kinds: buildKinds({ emailSender, config }),
    });
  }

  return {
    ministryInvitationRepository,
    roleRepository,
    membershipRepository,
    ministryRepository,
    churchRepository,
    churchAccessRepository,
    outboxRepository,
    volunteerRepository,
    volunteerTransferRepository,
    authorityManager,
    unitOfWork,
    notificationRepository,
    notifications,
    schedulingNotifications,
    schedulingFacts,
    buildKinds,
    buildNotifier,
    churchIdentity,
    manager,
  };
}
