import { env } from '@church/env/server';
import {
  InboxNotificationManager,
  OutboxDrainer,
} from '@lunalabs/notifications';
import { debugEndpointsEnabled } from '../../api/utils/debug-endpoints';
import {
  AssignmentFactsReader,
  AssignmentLifecycle,
} from '../../application/assignment-lifecycle';
import { ChurchNotifications } from '../../application/church-notifications';
import { ChurchRecipients } from '../../application/church-recipients';
import { DbActiveChurchSelectionManager } from '../../application/db-active-church-selection-manager';
import { DbAssignmentManager } from '../../application/db-assignment-manager';
import { DbAssignmentProposalManager } from '../../application/db-assignment-proposal-manager';
import { DbAvailabilityCheckManager } from '../../application/db-availability-check-manager';
import { DbAvailabilityOpener } from '../../application/db-availability-opener';
import { DbChurchAccessManager } from '../../application/db-church-access-manager';
import { DbChurchIdentitySnapshotter } from '../../application/db-church-identity-snapshotter';
import { DbChurchSettingsManager } from '../../application/db-church-settings-manager';
import { DbCycleManager } from '../../application/db-cycle-manager';
import { DbElapsedCycleResolver } from '../../application/db-elapsed-cycle-resolver';
import { DbEventGroupManager } from '../../application/db-event-group-manager';
import { DbEventTemplateManager } from '../../application/db-event-template-manager';
import { DbInvitationListManager } from '../../application/db-invitation-list-manager';
import { DbMinistryInvitationManager } from '../../application/db-ministry-invitation-manager';
import { DbMinistryManager } from '../../application/db-ministry-manager';
import { DbMinistryMembersListManager } from '../../application/db-ministry-members-list-manager';
import { DbMinistryMembershipManager } from '../../application/db-ministry-membership-manager';
import { DbMinistryRoleManager } from '../../application/db-ministry-role-manager';
import { DbNotificationManager } from '../../application/db-notification-manager';
import { DbParticipationReader } from '../../application/db-participation-reader';
import { DbPeopleListManager } from '../../application/db-people-list-manager';
import { DbPlanningEventManager } from '../../application/db-planning-event-manager';
import { DbPrepareManager } from '../../application/db-prepare-manager';
import { DbPublicChurchProfileManager } from '../../application/db-public-church-profile-manager';
import { DbPublicEventManager } from '../../application/db-public-event-manager';
import { DbRedemptionManager } from '../../application/db-redemption-manager';
import { DbScheduleBuilderReader } from '../../application/db-schedule-builder-reader';
import { DbScheduleChangeReader } from '../../application/db-schedule-change-reader';
import { DbScheduleExportReader } from '../../application/db-schedule-export-reader';
import { DbSchedulePublisher } from '../../application/db-schedule-publisher';
import { DbScheduleReadModel } from '../../application/db-schedule-read-model';
import { DbSchedulingAuthority } from '../../application/db-scheduling-authority';
import { DbSectorManager } from '../../application/db-sector-manager';
import { DbSetupProgressManager } from '../../application/db-setup-progress-manager';
import { DbSwapRequestListManager } from '../../application/db-swap-request-list-manager';
import { DbSwapRequestManager } from '../../application/db-swap-request-manager';
import { DbUsualSetupManager } from '../../application/db-usual-setup-manager';
import { DbVolunteerHomeManager } from '../../application/db-volunteer-home-manager';
import { DbVolunteerManager } from '../../application/db-volunteer-manager';
import { DbVolunteerTransferManager } from '../../application/db-volunteer-transfer-manager';
import { InvitationVerificationCodeManager } from '../../application/invitation-verification-code-manager';
import { ScheduleBaseline } from '../../application/schedule-baseline';
import { SchedulePublishedNotices } from '../../application/schedule-published-notices';
import { SchedulingCalendarChange } from '../../application/scheduling-calendar-change';
import { SchedulingMinistryMembershipChange } from '../../application/scheduling-ministry-membership-change';
import { SchedulingNotificationFacts } from '../../application/scheduling-notification-facts';
import { SchedulingVolunteerHomeAnswer } from '../../application/scheduling-volunteer-home-answer';
import { SwapRequestCoverNotices } from '../../application/swap-request-cover-notices';
import { UndoWindows } from '../../application/undo-windows';
import { UsualSetupStaffingSeeder } from '../../application/usual-setup-staffing-seeder';
import { notificationRequestDataSchemas as coreNotificationRequestDataSchemas } from '../../domain/notification-kinds';
import { notificationRequestDataSchemas as schedulingNotificationRequestDataSchemas } from '../../domain/scheduling-notification-kinds';
import { ProfileSeeder } from '../../domain/services/church-identity/profile-seeder';
import { CycleEventGenerator } from '../../domain/services/planning/cycle-event-generator';
import { ShiftSplitter } from '../../domain/services/scheduling/shift-splitter';
import { ConsoleRedemptionFailureLog } from '../../infrastructure/services/console-redemption-failure-log';
import { buildChurchNotifier } from './build-church-notifier';
import type { BuildManagersInput, Managers } from './build-managers.types';
import { buildNotificationKinds } from './build-notification-kinds';
import { inboxKinds } from './notification-kinds';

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
    ministryMembershipRepository,
    membershipSchedulingRepository,
    schedulingMinistryRepository,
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
}: BuildManagersInput): Managers {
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
  });
  const schedulingNotifications = new ChurchNotifications({
    outboxRepository,
    churchIdentity,
    schemas: schedulingNotificationRequestDataSchemas,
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
  const ministryManager =
    overrides.ministryManager ??
    new DbMinistryManager({
      ministryRepo: ministryRepository,
      volunteerRepo: volunteerRepository,
      invitationRepo: ministryInvitationRepository,
      unitOfWork,
      sectorRepo: sectorRepository,
      roleRepo: roleRepository,
    });
  const ministryRoleManager =
    overrides.ministryRoleManager ??
    new DbMinistryRoleManager({
      ministryRepository,
      roleRepository,
      unitOfWork,
      archiveBlockerAnswers,
    });
  const sectorManager =
    overrides.sectorManager ??
    new DbSectorManager({
      ministryRepository,
      sectorRepository,
      unitOfWork,
      archiveBlockerAnswers,
    });
  const ministryInvitationManager =
    overrides.ministryInvitationManager ??
    new DbMinistryInvitationManager({
      repo: ministryInvitationRepository,
      roleRepository,
      ministryRepository,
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
    }),
  ];
  const redemptionManager =
    overrides.redemptionManager ??
    new DbRedemptionManager({
      churchRepository,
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
      identityGateway: redemptionIdentityGateway,
      invitationRepository: ministryInvitationRepository,
      notifications: coreNotifications,
      securityLogRepository,
      unitOfWork,
      volunteerRepository,
      volunteerTransferRepository,
      membershipChanges,
    });
  const elapsedCycleResolver = new DbElapsedCycleResolver({
    churchRepository,
    cycleRepository,
  });
  const notificationKinds = buildNotificationKinds({
    config,
    invitationRepository: ministryInvitationRepository,
    churchRepository,
    ministryRepository,
    roleRepository,
    membershipRepository: ministryMembershipRepository,
    volunteerTransferRepository,
    schedulingFacts: new SchedulingNotificationFacts({
      churchRepository,
      ministryRepository,
      cycleRepository,
      eventRepository: planningEventRepository,
      availabilityCheckRepository,
      webBaseUrl: env.CORS_ORIGIN,
    }),
    emailPreparer: emailSender,
    webBaseUrl: env.CORS_ORIGIN,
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
      staffingSeeder,
      volunteerRepository,
      notifications: schedulingNotifications,
      shiftRepository,
      churchRepository,
      recipients,
      assignmentRepository,
      unavailableShiftRepository,
      assignmentLifecycle,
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
    new DbEventGroupManager({ eventGroupRepository, unitOfWork });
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

  const peopleListManager =
    overrides.peopleListManager ??
    new DbPeopleListManager({
      peopleListRepository,
      authorityManager,
      config,
    });
  const ministryMembersListManager =
    overrides.ministryMembersListManager ??
    new DbMinistryMembersListManager({ ministryMembersRepository, config });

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
    });

  const ministryMembershipManager =
    overrides.ministryMembershipManager ??
    new DbMinistryMembershipManager({
      authorityManager,
      churchAccessRepository,
      membershipRepository: ministryMembershipRepository,
      roleRepository,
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
    ministryMembershipManager,
  };
}
