import { env } from '@church/env/server';
import {
  InboxNotificationManager,
  OutboxDrainer,
} from '@lunalabs/notifications';
import { buildAccountDeletionShares } from './account-deletion-shares';
import { buildChurchNotifier } from './build-church-notifier';
import type { BuildManagersInput, Managers } from './build-managers.types';
import { buildNotificationKinds } from './build-notification-kinds';
import { inboxKinds, notificationNamedFields } from './notification-kinds';
import { RETENTION_SHARES } from './retention-shares';
import { SWITCHABLE_MODULES } from './switchable-modules';
import { BillInvoiceReader } from '@/modules/billing/application/bill-invoice-reader';
import { BillIssuer } from '@/modules/billing/application/bill-issuer';
import { BillSettler } from '@/modules/billing/application/bill-settler';
import { BillingChurchDeletion } from '@/modules/billing/application/billing-church-deletion';
import { BillingModuleSwitch } from '@/modules/billing/application/billing-module-switch';
import { BillingOwnershipTransfer } from '@/modules/billing/application/billing-ownership-transfer';
import { BillingProfileManager } from '@/modules/billing/application/billing-profile-manager';
import { BillingReader } from '@/modules/billing/application/billing-reader';
import { BillingStanding } from '@/modules/billing/application/billing-standing';
import { ListPriceReader } from '@/modules/billing/application/list-price-reader';
import { NextBillPreviewer } from '@/modules/billing/application/next-bill-previewer';
import { billingNotificationRequestDataSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import { billingGrantedChurchRoles } from '@/modules/billing/domain/permissions/billing-permissions';
import { AccountDeletionLeaderNotice } from '@/modules/core/application/account-deletion-leader-notice';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { ChurchRecipients } from '@/modules/core/application/church-recipients';
import { DbAccountDeletionManager } from '@/modules/core/application/db-account-deletion-manager';
import { DbAccountPhotoManager } from '@/modules/core/application/db-account-photo-manager';
import { DbActiveChurchSelectionManager } from '@/modules/core/application/db-active-church-selection-manager';
import { DbChurchAccessManager } from '@/modules/core/application/db-church-access-manager';
import { DbChurchIdentitySnapshotter } from '@/modules/core/application/db-church-identity-snapshotter';
import { DbChurchModuleManager } from '@/modules/core/application/db-church-module-manager';
import { DbChurchSettingsManager } from '@/modules/core/application/db-church-settings-manager';
import { DbCycleManager } from '@/modules/core/application/db-cycle-manager';
import { DbElapsedCycleResolver } from '@/modules/core/application/db-elapsed-cycle-resolver';
import { DbEventTemplateManager } from '@/modules/core/application/db-event-template-manager';
import { DbInvitationListManager } from '@/modules/core/application/db-invitation-list-manager';
import { DbMinistryInvitationManager } from '@/modules/core/application/db-ministry-invitation-manager';
import { DbMinistryManager } from '@/modules/core/application/db-ministry-manager';
import { DbMinistryMembersListManager } from '@/modules/core/application/db-ministry-members-list-manager';
import { DbMinistryMembershipManager } from '@/modules/core/application/db-ministry-membership-manager';
import { DbMinistryRoleManager } from '@/modules/core/application/db-ministry-role-manager';
import { DbNotificationManager } from '@/modules/core/application/db-notification-manager';
import { DbOwnershipTransferManager } from '@/modules/core/application/db-ownership-transfer-manager';
import { DbPeopleListManager } from '@/modules/core/application/db-people-list-manager';
import { DbPlanningEventManager } from '@/modules/core/application/db-planning-event-manager';
import { DbPublicChurchProfileManager } from '@/modules/core/application/db-public-church-profile-manager';
import { DbPublicEventManager } from '@/modules/core/application/db-public-event-manager';
import { DbRedemptionManager } from '@/modules/core/application/db-redemption-manager';
import { DbSectorManager } from '@/modules/core/application/db-sector-manager';
import { DbSetupProgressManager } from '@/modules/core/application/db-setup-progress-manager';
import { DbVolunteerHomeManager } from '@/modules/core/application/db-volunteer-home-manager';
import { DbVolunteerTransferManager } from '@/modules/core/application/db-volunteer-transfer-manager';
import { InvitationVerificationCodeManager } from '@/modules/core/application/invitation-verification-code-manager';
import { RunningTimeBlockReader } from '@/modules/core/application/running-time-block-reader';
import { UndoWindows } from '@/modules/core/application/undo-windows';
import { coreNotificationRequestDataSchemas } from '@/modules/core/domain/notification-kinds';
import { coreGrantedChurchRoles } from '@/modules/core/domain/permissions/core-permissions';
import { CycleEventGenerator } from '@/modules/core/domain/services/planning/cycle-event-generator';
import { ConsoleAccountDeletionLog } from '@/modules/core/infrastructure/services/console-account-deletion-log';
import { ConsoleAccountPhotoLog } from '@/modules/core/infrastructure/services/console-account-photo-log';
import { ConsoleRedemptionFailureLog } from '@/modules/core/infrastructure/services/console-redemption-failure-log';
import {
  AssignmentFactsReader,
  AssignmentLifecycle,
} from '@/modules/scheduling/application/assignment-lifecycle';
import { DbAssignmentManager } from '@/modules/scheduling/application/db-assignment-manager';
import { DbAssignmentProposalManager } from '@/modules/scheduling/application/db-assignment-proposal-manager';
import { DbAvailabilityCheckManager } from '@/modules/scheduling/application/db-availability-check-manager';
import { DbAvailabilityOpener } from '@/modules/scheduling/application/db-availability-opener';
import { DbEventGroupManager } from '@/modules/scheduling/application/db-event-group-manager';
import { DbMinistrySchedulingManager } from '@/modules/scheduling/application/db-ministry-scheduling-manager';
import { DbParticipationReader } from '@/modules/scheduling/application/db-participation-reader';
import { DbPrepareManager } from '@/modules/scheduling/application/db-prepare-manager';
import { DbScheduleBuilderReader } from '@/modules/scheduling/application/db-schedule-builder-reader';
import { DbScheduleChangeReader } from '@/modules/scheduling/application/db-schedule-change-reader';
import { DbScheduleExportReader } from '@/modules/scheduling/application/db-schedule-export-reader';
import { DbSchedulePublisher } from '@/modules/scheduling/application/db-schedule-publisher';
import { DbScheduleReadModel } from '@/modules/scheduling/application/db-schedule-read-model';
import { DbSchedulingAuthority } from '@/modules/scheduling/application/db-scheduling-authority';
import { DbSwapRequestListManager } from '@/modules/scheduling/application/db-swap-request-list-manager';
import { DbSwapRequestManager } from '@/modules/scheduling/application/db-swap-request-manager';
import { DbUsualSetupManager } from '@/modules/scheduling/application/db-usual-setup-manager';
import { DbVolunteerManager } from '@/modules/scheduling/application/db-volunteer-manager';
import { ScheduleBaseline } from '@/modules/scheduling/application/schedule-baseline';
import { SchedulePublishedNotices } from '@/modules/scheduling/application/schedule-published-notices';
import { SchedulingCalendarChange } from '@/modules/scheduling/application/scheduling-calendar-change';
import { SchedulingMinistryMembershipChange } from '@/modules/scheduling/application/scheduling-ministry-membership-change';
import { SchedulingNotificationFacts } from '@/modules/scheduling/application/scheduling-notification-facts';
import { SchedulingServedModule } from '@/modules/scheduling/application/scheduling-served-module';
import { SchedulingVolunteerHomeAnswer } from '@/modules/scheduling/application/scheduling-volunteer-home-answer';
import { SwapRequestCoverNotices } from '@/modules/scheduling/application/swap-request-cover-notices';
import { UsualSetupStaffingSeeder } from '@/modules/scheduling/application/usual-setup-staffing-seeder';
import { schedulingNotificationRequestDataSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { ProfileSeeder } from '@/modules/scheduling/domain/services/church-identity/profile-seeder';
import { ShiftSplitter } from '@/modules/scheduling/domain/services/scheduling/shift-splitter';
import { debugEndpointsEnabled } from '@/shared/api/utils/debug-endpoints';

export function buildManagers({
  config,
  overrides,
  repositories: {
    eventRepository,
    eventTemplateRepository,
    templatePrecedenceRepository,
    cycleRepository,
    planningEventRepository,
    volunteerRepository,
    assignmentRepository,
    swapRequestRepository,
    assignmentAuditRepository,
    assignmentProposalApplicationRepository,
    unavailableShiftRepository,
    availabilityCheckRepository,
    ministryParticipationRepository,
    usualSetupRepository,
    usuallyServesRepository,
    actuallyServesRepository,
    shiftRepository,
    churchRepository,
    publicEventRepository,
    churchProgrammeRepository,
    ministryRepository,
    invitationVerificationCodeRepository,
    redemptionRepository,
    volunteerTransferRepository,
    securityLogRepository,
    ministryInvitationRepository,
    outboxRepository,
    roleRepository,
    sectorRepository,
    archiveBlockerAnswers,
    scheduleExportRepository,
    eventGroupRepository,
    ministrySchedulingSettingsRepository,
    eventTimeBlockRepository,
    notificationRepository,
    invitationListRepository,
    peopleListRepository,
    ministryMembersRepository,
    setupProgressRepository,
    churchAccessRepository,
    churchModuleRepository,
    runningTimeBlockRepository,
    ownershipTransferRepository,
    operatorActionRepository,
    platformSettingsRepository,
    ministryMembershipRepository,
    membershipSchedulingRepository,
    accountDeletionRepository,
    accountPhotoRepository,
    namedMessageRepository,
    schedulingAccountDeletionRepository,
    schedulingMinistryRepository,
    priceTableRepository,
    memberCountRepository,
    moduleTrialRepository,
    courtesyRepository,
    billingAudienceRepository,
    termsRepository,
    billingProfileRepository,
    pixAutomaticRepository,
    churchLegalDetailsRepository,
    billRepository,
    billInvoiceRepository,
    graceRepository,
    providerCleanUpRepository,
    chargeRepository,
    billNoticeRepository,
    unitOfWork,
  },
  services: {
    redemptionIdentityGateway,
    emailSender,
    verificationCodeInspector,
    errorReporter,
    tracing,
    objectStorage,
    typstRenderer,
  },
  auth: { churchMembershipRepository, authorityManager, activeChurchResolver },
  paymentProvider,
  invoiceProvider,
  invoiceSettings,
}: BuildManagersInput): Managers {
  const issuesBills = paymentProvider !== null;
  // One instance each, shared by every manager; each call runs in the caller's transaction.
  const assignmentLifecycle = new AssignmentLifecycle({
    assignmentRepository,
    auditRepository: assignmentAuditRepository,
    swapRequestRepository,
    participationRepository: ministryParticipationRepository,
  });
  const assignmentFactsReader = new AssignmentFactsReader({
    assignmentRepository,
    shiftRepository,
    eventRepository,
    eventTimeBlockRepository,
    volunteerRepository,
    unavailableShiftRepository,
  });
  const churchIdentity = new DbChurchIdentitySnapshotter({
    churchRepository,
    objectStorage,
  });
  // One enqueue per Module, each built from that Module's stored schemas.
  const coreNotifications = new ChurchNotifications({
    outboxRepository,
    churchIdentity,
    schemas: coreNotificationRequestDataSchemas,
    namedFields: notificationNamedFields,
  });
  const schedulingNotifications = new ChurchNotifications({
    outboxRepository,
    churchIdentity,
    schemas: schedulingNotificationRequestDataSchemas,
    namedFields: notificationNamedFields,
  });
  const billingNotifications =
    overrides.billingNotifications ??
    new ChurchNotifications({
      outboxRepository,
      churchIdentity,
      schemas: billingNotificationRequestDataSchemas,
      namedFields: notificationNamedFields,
    });
  const switchableModules = overrides.switchableModules ?? SWITCHABLE_MODULES;
  const billIssuer =
    overrides.billIssuer ??
    new BillIssuer({
      churchRepository,
      churchModuleRepository,
      courtesyRepository,
      memberCountRepository,
      priceTableRepository,
      billingProfileRepository,
      billRepository,
      errorReporter,
      switchableModules,
      issuesBills,
      minimumChargeCents: paymentProvider?.minimumChargeCents() ?? 0,
    });
  const billingStanding =
    overrides.billingStanding ??
    new BillingStanding({
      graceRepository,
      platformSettingsRepository,
      churchModuleRepository,
    });
  const listPriceReader =
    overrides.listPriceReader ??
    new ListPriceReader({
      churchRepository,
      memberCountRepository,
      priceTableRepository,
    });
  const moduleSwitchBilling =
    overrides.moduleSwitchBilling ??
    new BillingModuleSwitch({
      authorityManager,
      churchRepository,
      listPriceReader,
      moduleTrialRepository,
      courtesyRepository,
      termsRepository,
      billingAudienceRepository,
      notifications: billingNotifications,
      billIssuer,
      billingStanding,
      churchModuleRepository,
      config,
    });
  // Undoable actions hold their Notifications under it (`notifications`'
  // `hold`), answer with its window and cancel it in their undo.
  const undoWindows =
    overrides.undoWindows ?? new UndoWindows({ outboxRepository, config });
  const scheduleBaseline = new ScheduleBaseline({
    eventRepository,
    participationRepository: ministryParticipationRepository,
    roleRepository,
    shiftRepository,
  });
  const swapRequestCoverNotices = new SwapRequestCoverNotices({
    churchRepository,
    ministryRepository,
    swapRequestRepository,
    volunteerRepository,
    notifications: schedulingNotifications,
    scheduleBaseline,
  });
  const scheduleChangeReader = new DbScheduleChangeReader({
    assignmentRepository,
    participationRepository: ministryParticipationRepository,
    roleRepository,
    shiftRepository,
  });
  const schedulePublishedNotices = new SchedulePublishedNotices({
    churchRepository,
    cycleRepository,
    eventRepository: planningEventRepository,
    ministryRepository,
    notifications: schedulingNotifications,
    participationRepository: ministryParticipationRepository,
    volunteerRepository,
    scheduleChangeReader,
  });
  const assignmentManager =
    overrides.assignmentManager ??
    new DbAssignmentManager({
      assignmentRepo: assignmentRepository,
      auditRepo: assignmentAuditRepository,
      shiftRepository,
      participationRepository: ministryParticipationRepository,
      cycleRepository,
      assignmentLifecycle,
      assignmentFactsReader,
      swapRequestCoverNotices,
      schedulePublishedNotices,
      unitOfWork,
    });
  const eventTemplateManager =
    overrides.eventTemplateManager ??
    new DbEventTemplateManager({
      templateRepository: eventTemplateRepository,
      precedenceRepository: templatePrecedenceRepository,
      unitOfWork,
    });
  // Every Module that Ministries serve; Scheduling only, today.
  const servedModules = [
    new SchedulingServedModule({
      repository: ministrySchedulingSettingsRepository,
    }),
  ];
  const ministryManager =
    overrides.ministryManager ??
    new DbMinistryManager({
      ministryRepo: ministryRepository,
      invitationRepo: ministryInvitationRepository,
      churchAccessRepository,
      unitOfWork,
      sectorRepo: sectorRepository,
      roleRepo: roleRepository,
      servedModules,
    });
  const ministryRoleManager =
    overrides.ministryRoleManager ??
    new DbMinistryRoleManager({
      ministryRepository,
      roleRepository,
      unitOfWork,
      archiveBlockerAnswers,
      churchModuleRepository,
      churchAccessRepository,
    });
  const sectorManager =
    overrides.sectorManager ??
    new DbSectorManager({
      ministryRepository,
      sectorRepository,
      unitOfWork,
      archiveBlockerAnswers,
      churchModuleRepository,
      churchAccessRepository,
    });
  const ministryInvitationManager =
    overrides.ministryInvitationManager ??
    new DbMinistryInvitationManager({
      repo: ministryInvitationRepository,
      roleRepository,
      ministryRepository,
      churchAccessRepository,
      authorityManager,
      unitOfWork,
      notifications: coreNotifications,
      churchIdentity,
      config,
    });
  const invitationVerificationCodeManager =
    overrides.invitationVerificationCodeManager ??
    new InvitationVerificationCodeManager({
      repository: invitationVerificationCodeRepository,
      emailSender,
      churchIdentity,
      verificationCodeSecret: env.BETTER_AUTH_SECRET,
      config,
    });
  const availabilityOpener = new DbAvailabilityOpener({
    availabilityCheckRepository,
    participationRepository: ministryParticipationRepository,
    cycleRepository,
    ministryRepository,
    churchRepository,
  });
  // Every Module that answers a Ministry Membership change; Scheduling only, today.
  const membershipChanges = [
    new SchedulingMinistryMembershipChange({
      availabilityOpener,
      notifications: schedulingNotifications,
      repository: membershipSchedulingRepository,
      churchModuleRepository,
    }),
  ];
  const redemptionManager =
    overrides.redemptionManager ??
    new DbRedemptionManager({
      churchRepository,
      churchAccessRepository,
      identityGateway: redemptionIdentityGateway,
      invitationRepository: ministryInvitationRepository,
      invitationVerificationCodeManager,
      redemptionRepository,
      securityLogRepository,
      unitOfWork,
      verificationCodeRepository: invitationVerificationCodeRepository,
      failureLog: new ConsoleRedemptionFailureLog(),
      membershipChanges,
      verificationCodeInspector: debugEndpointsEnabled()
        ? verificationCodeInspector
        : undefined,
    });
  const volunteerTransferManager =
    overrides.volunteerTransferManager ??
    new DbVolunteerTransferManager({
      churchRepository,
      churchAccessRepository,
      identityGateway: redemptionIdentityGateway,
      invitationRepository: ministryInvitationRepository,
      notifications: coreNotifications,
      securityLogRepository,
      unitOfWork,
      volunteerRepository,
      volunteerTransferRepository,
      churchModuleRepository,
      membershipChanges,
    });
  const elapsedCycleResolver = new DbElapsedCycleResolver({
    churchRepository,
    cycleRepository,
  });
  const notificationKinds = buildNotificationKinds({
    config,
    authorityManager,
    invitationRepository: ministryInvitationRepository,
    churchRepository,
    churchModuleRepository,
    ministryRepository,
    roleRepository,
    membershipRepository: ministryMembershipRepository,
    volunteerTransferRepository,
    ownershipTransferRepository,
    schedulingFacts: new SchedulingNotificationFacts({
      authorityManager,
      churchRepository,
      ministryRepository,
      cycleRepository,
      eventRepository: planningEventRepository,
      availabilityCheckRepository,
      participationRepository: ministryParticipationRepository,
      swapRequestRepository,
      ministrySchedulingSettingsRepository,
      webBaseUrl: env.CORS_ORIGIN,
    }),
    emailPreparer: emailSender,
    webBaseUrl: env.CORS_ORIGIN,
    billingAudienceRepository,
    platformSettingsRepository,
    billingStanding,
    chargeRepository,
    billNoticeRepository,
  });
  const outboxDrainer =
    overrides.outboxDrainer ??
    new OutboxDrainer({
      outboxRepository,
      kinds: notificationKinds,
      emailTransport: emailSender,
      notifier: buildChurchNotifier({
        config,
        churchRepository,
        notificationRepository,
        outboxRepository,
        emailSender,
        unitOfWork,
        kinds: notificationKinds,
      }),
      unitOfWork,
      policy: config.outbox,
      errorReporter,
      tracing,
    });
  const staffingSeeder = new UsualSetupStaffingSeeder({
    profileSeeder: new ProfileSeeder(),
    participationRepository: ministryParticipationRepository,
    actuallyServesRepository,
    shiftRepository,
    usualSetupRepository,
    ministryRepository,
    ministrySchedulingSettingsRepository,
  });
  const recipients = new ChurchRecipients({
    churchRepository,
    volunteerRepository,
  });
  // Every Module that answers a calendar change; Scheduling only, today.
  const calendarChanges = [
    new SchedulingCalendarChange({
      participationRepository: ministryParticipationRepository,
      ministrySchedulingSettingsRepository,
      staffingSeeder,
      volunteerRepository,
      notifications: schedulingNotifications,
      shiftRepository,
      churchRepository,
      recipients,
      assignmentRepository,
      unavailableShiftRepository,
      assignmentLifecycle,
      churchModuleRepository,
    }),
  ];
  const cycleManager =
    overrides.cycleManager ??
    new DbCycleManager({
      cycleRepository: cycleRepository,
      eventRepository: planningEventRepository,
      churchRepository,
      unitOfWork,
      actuallyServesRepository,
      calendarChanges,
      servedModules,
    });
  const planningEventManager =
    overrides.planningEventManager ??
    new DbPlanningEventManager({
      cycleEventGenerator: new CycleEventGenerator(),
      cycleRepository: cycleRepository,
      eventRepository: planningEventRepository,
      templateRepository: eventTemplateRepository,
      precedenceRepository: templatePrecedenceRepository,
      churchRepository,
      unitOfWork,
      eventTimeBlockRepository,
      calendarChanges,
    });
  // Every Module that answers the Volunteer's Home; Scheduling only, today.
  const homeAnswers = [
    new SchedulingVolunteerHomeAnswer({
      assignmentRepo: assignmentRepository,
      swapRequestRepo: swapRequestRepository,
      eventRepo: eventRepository,
      shiftRepo: shiftRepository,
      participationRepo: ministryParticipationRepository,
      roleRepo: roleRepository,
      churchRepo: churchRepository,
      config,
    }),
  ];
  const volunteerHomeManager =
    overrides.volunteerHomeManager ??
    new DbVolunteerHomeManager({
      volunteerRepo: volunteerRepository,
      ministryRepo: ministryRepository,
      notificationRepo: notificationRepository,
      notificationKinds,
      homeAnswers,
    });
  const volunteerManager =
    overrides.volunteerManager ??
    new DbVolunteerManager({
      volunteerRepo: volunteerRepository,
      assignmentRepo: assignmentRepository,
      swapRequestRepo: swapRequestRepository,
      unavailableShiftRepo: unavailableShiftRepository,
      cycleRepo: cycleRepository,
      eventRepo: eventRepository,
      shiftRepo: shiftRepository,
      ministryRepo: ministryRepository,
      participationRepo: ministryParticipationRepository,
      roleRepo: roleRepository,
      availabilityCheckRepo: availabilityCheckRepository,
      churchRepo: churchRepository,
      authorityManager,
      unitOfWork,
      objectStorage,
    });
  const swapRequestListManager =
    overrides.swapRequestListManager ??
    new DbSwapRequestListManager({ swapRequestRepo: swapRequestRepository });
  const swapRequestManager =
    overrides.swapRequestManager ??
    new DbSwapRequestManager({
      swapRequestRepo: swapRequestRepository,
      assignmentRepo: assignmentRepository,
      participationRepo: ministryParticipationRepository,
      shiftRepo: shiftRepository,
      eventRepo: eventRepository,
      ministryRepo: ministryRepository,
      roleRepo: roleRepository,
      churchRepo: churchRepository,
      volunteerRepo: volunteerRepository,
      recipients: new ChurchRecipients({
        churchRepository,
        volunteerRepository,
      }),
      notifications: schedulingNotifications,
      undoWindows,
      auditRepo: assignmentAuditRepository,
      assignmentLifecycle,
      assignmentFactsReader,
      coverNotices: swapRequestCoverNotices,
      scheduleBaseline,
      cycleRepo: cycleRepository,
      authorityManager,
      unitOfWork,
      config,
    });
  const participationReader = new DbParticipationReader({
    assignmentRepository,
    availabilityCheckRepository,
    ministryRepository,
    ministrySchedulingSettingsRepository,
    participationRepository: ministryParticipationRepository,
    roleRepository,
    sectorRepository,
    shiftRepository,
    unavailableShiftRepository,
    volunteerRepository,
  });
  const prepareManager =
    overrides.prepareManager ??
    new DbPrepareManager({
      ministrySchedulingSettingsRepository,
      shiftSplitter: new ShiftSplitter(),
      assignmentRepository,
      churchRepository,
      cycleRepository,
      eventRepository: planningEventRepository,
      eventTimeBlockRepository,
      ministryRepository,
      participationRepository: ministryParticipationRepository,
      actuallyServesRepository,
      shiftRepository,
      staffingSeeder,
      unavailableShiftRepository,
      unitOfWork,
      participationReader,
    });
  const schedulingAuthority =
    overrides.schedulingAuthority ??
    new DbSchedulingAuthority({
      ministryRepository: schedulingMinistryRepository,
      authorityManager,
    });
  const usualSetupManager =
    overrides.usualSetupManager ??
    new DbUsualSetupManager({
      eventTemplateRepository,
      ministryRepository,
      ministrySchedulingSettingsRepository,
      unitOfWork,
      usualSetupRepository,
      usuallyServesRepository,
      participationReader,
    });
  const ministrySchedulingManager =
    overrides.ministrySchedulingManager ??
    new DbMinistrySchedulingManager({
      ministryRepository,
      ministrySchedulingSettingsRepository,
      unitOfWork,
    });
  const scheduleBuilderReader =
    overrides.scheduleBuilderReader ??
    new DbScheduleBuilderReader({
      cycleRepository,
      eventRepository: planningEventRepository,
      ministryRepository,
      participationRepository: ministryParticipationRepository,
      roleRepository,
      shiftRepository,
      unitOfWork,
      volunteerRepository,
      scheduleChangeReader,
      participationReader,
      objectStorage,
    });
  const assignmentProposalManager =
    overrides.assignmentProposalManager ??
    new DbAssignmentProposalManager({
      assignmentRepository,
      availabilityCheckRepository,
      cycleRepository,
      eventRepository: planningEventRepository,
      assignmentLifecycle,
      ministryRepository,
      participationRepository: ministryParticipationRepository,
      proposalApplicationRepository: assignmentProposalApplicationRepository,
      shiftRepository,
      unitOfWork,
      participationReader,
    });
  const scheduleReadModel =
    overrides.scheduleReadModel ??
    new DbScheduleReadModel({
      churchRepository,
      eventRepository: planningEventRepository,
      ministryRepository,
      participationRepository: ministryParticipationRepository,
      unitOfWork,
      scheduleChangeReader,
    });
  const scheduleExportReader =
    overrides.scheduleExportReader ??
    new DbScheduleExportReader({
      scheduleExportRepository,
      eventGroupRepository,
      scheduleChangeReader,
      unitOfWork,
      typstRenderer,
    });
  const eventGroupManager =
    overrides.eventGroupManager ??
    new DbEventGroupManager({
      eventGroupRepository,
      ministryRepository,
      ministrySchedulingSettingsRepository,
      unitOfWork,
    });
  const schedulePublisher =
    overrides.schedulePublisher ??
    new DbSchedulePublisher({
      churchRepository,
      cycleRepository,
      eventRepository: planningEventRepository,
      ministryRepository,
      notifications: schedulingNotifications,
      participationRepository: ministryParticipationRepository,
      shiftRepository,
      unitOfWork,
      volunteerRepository,
      scheduleChangeReader,
      publishedNotices: schedulePublishedNotices,
    });
  const availabilityCheckManager =
    overrides.availabilityCheckManager ??
    new DbAvailabilityCheckManager({
      participationRepository: ministryParticipationRepository,
      availabilityCheckRepository,
      cycleRepository,
      ministryRepository,
      churchRepository,
      availabilityOpener,
      notifications: schedulingNotifications,
      unitOfWork,
      config,
    });
  const activeChurchSelectionManager =
    overrides.activeChurchSelectionManager ??
    new DbActiveChurchSelectionManager({
      membershipRepository: churchMembershipRepository,
      authorityManager,
      activeChurchResolver,
      churchRepository,
      objectStorage,
    });

  const notificationManager =
    overrides.notificationManager ??
    new DbNotificationManager({
      inbox: new InboxNotificationManager({
        notificationRepository,
        defaultPageSize: config.notifications.pageSize,
      }),
      notificationKinds,
      inboxKinds,
      churchRepository,
      ministryRepository,
    });

  const invitationListManager =
    overrides.invitationListManager ??
    new DbInvitationListManager({
      invitationListRepository,
      authorityManager,
      defaultPageSize: config.invitations.pageSize,
    });

  // The Church-wide Access Roles one person gives another, each Module's own.
  const grantableRoles = [
    ...coreGrantedChurchRoles,
    ...billingGrantedChurchRoles,
  ];
  const ownershipTransferManager =
    overrides.ownershipTransferManager ??
    new DbOwnershipTransferManager({
      authorityManager,
      churchRepository,
      churchAccessRepository,
      ownershipTransferRepository,
      platformSettingsRepository,
      operatorActions: operatorActionRepository,
      unitOfWork,
      notifications: coreNotifications,
      config,
      // No provider, no authorization: nothing can be on file.
      ...(paymentProvider
        ? {
            ownershipTransferBilling: new BillingOwnershipTransfer({
              paymentProvider,
              pixAutomaticRepository,
              notifications: billingNotifications,
            }),
          }
        : {}),
    });
  const accountDeletionShares =
    overrides.accountDeletionShares ??
    buildAccountDeletionShares({
      accountDeletionRepository,
      namedMessageRepository,
      cycleRepository,
      ministryParticipationRepository,
      membershipSchedulingRepository,
      schedulingAccountDeletionRepository,
      config,
      emailPreparer: emailSender,
      leaderNotice: new AccountDeletionLeaderNotice({
        volunteerTransferRepository,
        notifications: coreNotifications,
      }),
    });
  // The same step for the person's own deletion and the operator's command.
  const churchDeletionBilling =
    overrides.churchDeletionBilling ??
    new BillingChurchDeletion({
      providerCleanUpRepository,
      provider: paymentProvider?.provider ?? null,
    });
  const accountDeletionManager =
    overrides.accountDeletionManager ??
    new DbAccountDeletionManager({
      unitOfWork,
      repository: accountDeletionRepository,
      churchAccessRepository,
      ownershipTransferManager,
      shares: accountDeletionShares,
      churchDeletionBilling,
      identityGateway: redemptionIdentityGateway,
      emailSender,
      deletionLog: new ConsoleAccountDeletionLog(),
      objectStorage,
      config,
    });
  const accountPhotoManager =
    overrides.accountPhotoManager ??
    new DbAccountPhotoManager({
      unitOfWork,
      repository: accountPhotoRepository,
      objectStorage,
      photoLog: new ConsoleAccountPhotoLog(),
    });
  const churchModuleManager =
    overrides.churchModuleManager ??
    new DbChurchModuleManager({
      authorityManager,
      churchAccessRepository,
      churchModuleRepository,
      churchRepository,
      cycleRepository,
      platformSettingsRepository,
      runningTimeBlockReader: new RunningTimeBlockReader({
        churchModuleRepository,
        runningTimeBlockRepository,
        servedModules,
      }),
      unitOfWork,
      billing: moduleSwitchBilling,
      switchableModules,
      retentionShares: RETENTION_SHARES,
      config,
    });
  const nextBillPreviewer =
    overrides.nextBillPreviewer ??
    new NextBillPreviewer({
      churchRepository,
      churchModuleRepository,
      courtesyRepository,
      priceTableRepository,
      billRepository,
      moduleSwitchBilling,
      billingStanding,
      switchableModules,
      errorReporter,
      config,
    });
  const billInvoiceReader =
    overrides.billInvoiceReader ??
    new BillInvoiceReader({
      billInvoiceRepository,
      invoiceSettings,
      invoiceProvider,
    });
  const billingReader =
    overrides.billingReader ??
    new BillingReader({
      courtesyRepository,
      billRepository,
      memberCountRepository,
      churchModuleRepository,
      priceTableRepository,
      pixAutomaticRepository,
      platformSettingsRepository,
      billInvoiceReader,
      provider: paymentProvider?.provider ?? null,
      policy: config.billing,
    });
  // Built after Core's switch: it unlocks through Core's command.
  const billSettler =
    overrides.billSettler ??
    new BillSettler({
      churchAccessRepository,
      billingStanding,
      moduleLockCommands: churchModuleManager,
      billingAudienceRepository,
      notifications: billingNotifications,
    });
  const billingProfileManager =
    overrides.billingProfileManager ??
    new BillingProfileManager({
      billingProfileRepository,
      churchLegalDetailsRepository,
      billRepository,
      churchAccessRepository,
      billSettler,
      authorityManager,
      unitOfWork,
    });
  const peopleListManager =
    overrides.peopleListManager ??
    new DbPeopleListManager({
      peopleListRepository,
      authorityManager,
      ownershipTransferManager,
      config,
      grantableRoles,
    });
  const ministryMembersListManager =
    overrides.ministryMembersListManager ??
    new DbMinistryMembersListManager({
      ministryMembersRepository,
      objectStorage,
      config,
    });

  const setupProgressManager =
    overrides.setupProgressManager ??
    new DbSetupProgressManager({ setupProgressRepository });

  const churchSettingsManager =
    overrides.churchSettingsManager ??
    new DbChurchSettingsManager({
      churchRepository,
      unitOfWork,
      objectStorage,
      publicOrigin: env.CORS_ORIGIN,
    });

  const publicChurchProfileManager =
    overrides.publicChurchProfileManager ??
    new DbPublicChurchProfileManager({
      churchRepository,
      objectStorage,
      programmeRepository: churchProgrammeRepository,
    });

  const publicEventManager =
    overrides.publicEventManager ??
    new DbPublicEventManager({ publicEventRepository, churchRepository });

  const churchAccessManager =
    overrides.churchAccessManager ??
    new DbChurchAccessManager({
      authorityManager,
      churchAccessRepository,
      unitOfWork,
      grantableRoles,
    });

  const ministryMembershipManager =
    overrides.ministryMembershipManager ??
    new DbMinistryMembershipManager({
      authorityManager,
      churchAccessRepository,
      membershipRepository: ministryMembershipRepository,
      roleRepository,
      churchModuleRepository,
      membershipChanges,
      notifications: coreNotifications,
      undoWindows,
      unitOfWork,
    });

  return {
    assignmentManager,
    eventTemplateManager,
    ministryManager,
    ministryInvitationManager,
    ministryRoleManager,
    sectorManager,
    invitationVerificationCodeManager,
    redemptionManager,
    volunteerTransferManager,
    accountDeletionShares,
    accountDeletionManager,
    churchDeletionBilling,
    accountPhotoManager,
    outboxDrainer,
    elapsedCycleResolver,
    undoWindows,
    cycleManager,
    planningEventManager,
    volunteerHomeManager,
    volunteerManager,
    swapRequestManager,
    swapRequestListManager,
    prepareManager,
    usualSetupManager,
    ministrySchedulingManager,
    schedulingAuthority,
    scheduleBuilderReader,
    assignmentProposalManager,
    scheduleReadModel,
    scheduleExportReader,
    eventGroupManager,
    schedulePublisher,
    availabilityCheckManager,
    activeChurchSelectionManager,
    notificationManager,
    invitationListManager,
    peopleListManager,
    ministryMembersListManager,
    setupProgressManager,
    churchSettingsManager,
    publicChurchProfileManager,
    publicEventManager,
    churchAccessManager,
    ownershipTransferManager,
    churchModuleManager,
    nextBillPreviewer,
    billingReader,
    billInvoiceReader,
    listPriceReader,
    moduleSwitchBilling,
    billingNotifications,
    billingProfileManager,
    billIssuer,
    billingStanding,
    billSettler,
    ministryMembershipManager,
  };
}
