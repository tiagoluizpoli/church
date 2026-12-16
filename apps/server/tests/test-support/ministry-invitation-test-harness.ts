import { type AppConfig, appConfig } from '@church/app-config';
import { ChurchNotifications } from '@/application/church-notifications';
import { DbAuthorityManager } from '@/application/db-authority-manager';
import { DbChurchIdentitySnapshotter } from '@/application/db-church-identity-snapshotter';
import { DbMinistryInvitationManager } from '@/application/db-ministry-invitation-manager';
import { SchedulingNotificationFacts } from '@/application/scheduling-notification-facts';
import type {
  ChurchNotifier,
  OutboxKindRegistry,
} from '@/domain/contracts/application/church-notifier';
import type { EmailSender } from '@/domain/contracts/infrastructure/email-sender';
import type { NotificationRepository } from '@/domain/contracts/infrastructure/notification.repository';
import { notificationRequestDataSchemas as coreNotificationRequestDataSchemas } from '@/domain/notification-kinds';
import { notificationRequestDataSchemas as schedulingNotificationRequestDataSchemas } from '@/domain/scheduling-notification-kinds';
import { DrizzleAuthorityActorResolver } from '@/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleSchedulingScopeResolver } from '@/infrastructure/auth/drizzle-scheduling-scope-resolver';
import {
  DrizzleAvailabilityCheckRepository,
  DrizzleChurchRepository,
  DrizzleCycleRepository,
  DrizzleMinistryInvitationRepository,
  DrizzleMinistryMembershipRepository,
  DrizzleMinistryRepository,
  DrizzleNotificationRepository,
  DrizzleOutboxRepository,
  DrizzlePlanningEventRepository,
  DrizzleRoleRepository,
  DrizzleUnitOfWork,
  DrizzleVolunteerRepository,
  DrizzleVolunteerTransferRepository,
} from '@/infrastructure/repositories';
import type { AnyDrizzleDb } from '@/infrastructure/repositories/drizzle-db.types';
import { buildChurchNotifier } from '@/main/di/build-church-notifier';
import { buildNotificationKinds } from '@/main/di/build-notification-kinds';
import { inboxKinds } from '@/main/di/notification-kinds';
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
  const outboxRepository = new DrizzleOutboxRepository({ db });
  const volunteerRepository = new DrizzleVolunteerRepository({ db });
  const volunteerTransferRepository = new DrizzleVolunteerTransferRepository({
    db,
  });
  const authorityManager = new DbAuthorityManager({
    actorRepository: new DrizzleAuthorityActorResolver({ db }),
    scopeRepository: new DrizzleSchedulingScopeResolver({ db }),
    ministryRepository: ministryRepository,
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
  });
  const schedulingNotifications = new ChurchNotifications({
    schemas: schedulingNotificationRequestDataSchemas,
    outboxRepository,
    churchIdentity,
  });
  const schedulingFacts = new SchedulingNotificationFacts({
    churchRepository,
    ministryRepository,
    cycleRepository: new DrizzleCycleRepository({ db }),
    eventRepository: new DrizzlePlanningEventRepository({ db }),
    availabilityCheckRepository: new DrizzleAvailabilityCheckRepository({ db }),
    webBaseUrl: 'https://app.test',
  });
  const manager = new DbMinistryInvitationManager({
    churchIdentity,
    repo: ministryInvitationRepository,
    roleRepository,
    ministryRepository,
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
      invitationRepository: ministryInvitationRepository,
      churchRepository,
      ministryRepository,
      roleRepository,
      membershipRepository,
      volunteerTransferRepository,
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
