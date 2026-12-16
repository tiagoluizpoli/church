import type { FastifyController } from '../../api/contracts/fastify-controller';
import { ActiveChurchController } from '../../api/controllers/active-church-controller';
import { AssignCycleController } from '../../api/controllers/assign-cycle-controller';
import { AssignStaffingController } from '../../api/controllers/assign-staffing-controller';
import { CallerCapabilitiesController } from '../../api/controllers/caller-capabilities-controller';
import { ChurchInvitationRedemptionController } from '../../api/controllers/church-invitation-redemption-controller';
import { ChurchSettingsController } from '../../api/controllers/church-settings-controller';
import { CycleAdminController } from '../../api/controllers/cycle-admin-controller';
import { EventGroupController } from '../../api/controllers/event-group-controller';
import { EventTemplateAdminController } from '../../api/controllers/event-template-admin-controller';
import { EventTimeBlockAdminController } from '../../api/controllers/event-time-block-admin-controller';
import { InvitationController } from '../../api/controllers/invitation-controller';
import { MinistryAdminController } from '../../api/controllers/ministry-admin-controller';
import { MinistryController } from '../../api/controllers/ministry-controller';
import { MinistryInvitationRedemptionController } from '../../api/controllers/ministry-invitation-redemption-controller';
import { MinistryMembersController } from '../../api/controllers/ministry-members-controller';
import { MinistryRoleController } from '../../api/controllers/ministry-role-controller';
import { NotificationController } from '../../api/controllers/notification-controller';
import { PeopleController } from '../../api/controllers/people-controller';
import { PlanningEventAdminController } from '../../api/controllers/planning-event-admin-controller';
import { PrepareAvailabilityController } from '../../api/controllers/prepare-availability-controller';
import { PrepareParticipationController } from '../../api/controllers/prepare-participation-controller';
import { PrepareScheduleController } from '../../api/controllers/prepare-schedule-controller';
import { PublicChurchProfileController } from '../../api/controllers/public-church-profile-controller';
import { RedemptionDebugController } from '../../api/controllers/redemption-debug-controller';
import { ScheduleExportController } from '../../api/controllers/schedule-export-controller';
import { SectorController } from '../../api/controllers/sector-controller';
import { SwapRequestController } from '../../api/controllers/swap-request-controller';
import { SwapRequestListController } from '../../api/controllers/swap-request-list-controller';
import { UsualSetupController } from '../../api/controllers/usual-setup-controller';
import { VolunteerController } from '../../api/controllers/volunteer-controller';
import {
  VolunteerScheduleController,
  VolunteerSchedulingController,
} from '../../api/controllers/volunteer-schedule-controller';
import { VolunteerTransferController } from '../../api/controllers/volunteer-transfer-controller';
import { memberNotificationSchemas } from '../../api/dtos/member-notification.dto';
import type { BuildControllersInput } from './build-controllers.types';
import { inboxKinds } from './notification-kinds';

export function buildControllers({
  config,
  managers: {
    assignmentManager,
    eventTemplateManager,
    ministryManager,
    ministryInvitationManager,
    ministryRoleManager,
    sectorManager,
    redemptionManager,
    volunteerTransferManager,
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
  },
  services: { webShell, sessionGateway },
  auth: { authorityGuard, activeChurchResolver },
}: BuildControllersInput): FastifyController[] {
  const memberNotifications = memberNotificationSchemas({ inboxKinds });
  return [
    new ActiveChurchController({
      activeChurchResolver,
      sessionGateway,
      selectionManager: activeChurchSelectionManager,
    }),
    new CycleAdminController({
      cycleManager,
      setupProgressManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new EventTemplateAdminController({
      eventTemplateManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new PlanningEventAdminController({
      planningEventManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new EventTimeBlockAdminController({
      planningEventManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new MinistryAdminController({
      usualSetupManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new ChurchSettingsController({
      churchSettingsManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new MinistryController({
      ministryManager,
      ministryInvitationManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
      config,
    }),
    new MinistryRoleController({
      ministryRoleManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new MinistryMembersController({
      ministryMembersListManager,
      ministryMembershipManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
      config,
    }),
    new SectorController({
      ministryManager,
      sectorManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new UsualSetupController({
      ministryManager,
      usualSetupManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new PrepareScheduleController({
      scheduleReadModel,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
      config,
    }),
    new PrepareParticipationController({
      prepareManager,
      scheduleReadModel,
      availabilityCheckManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
      schedulingAuthority,
    }),
    new PrepareAvailabilityController({
      availabilityCheckManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
      config,
    }),
    new AssignCycleController({
      scheduleBuilderReader,
      assignmentProposalManager,
      schedulePublisher,
      assignmentManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
      config,
    }),
    new AssignStaffingController({
      scheduleBuilderReader,
      scheduleReadModel,
      assignmentManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
      schedulingAuthority,
    }),
    new ScheduleExportController({
      scheduleExportReader,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new EventGroupController({
      eventGroupManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new CallerCapabilitiesController({
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new NotificationController({
      notificationManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
      maxPageSize: config.notifications.maxPageSize,
      memberNotifications,
    }),
    new InvitationController({
      invitationListManager,
      ministryInvitationManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
      maxPageSize: config.invitations.maxPageSize,
    }),
    new PeopleController({
      peopleListManager,
      churchAccessManager,
      ministryMembershipManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
      config,
    }),
    new ChurchInvitationRedemptionController({
      redemptionManager,
      sessionGateway,
      config,
    }),
    new MinistryInvitationRedemptionController({
      redemptionManager,
      sessionGateway,
      config,
    }),
    new VolunteerTransferController({
      volunteerTransferManager,
      sessionGateway,
      config,
    }),
    new RedemptionDebugController({ redemptionManager }),
    new PublicChurchProfileController({
      publicChurchProfileManager,
      publicEventManager,
      webShell,
      config,
    }),
    new VolunteerController({
      volunteerHomeManager,
      activeChurchResolver,
      sessionGateway,
      memberNotifications,
    }),
    new VolunteerSchedulingController({
      volunteerManager,
      activeChurchResolver,
      sessionGateway,
    }),
    new VolunteerScheduleController({
      volunteerManager,
      activeChurchResolver,
      sessionGateway,
    }),
    new SwapRequestController({
      swapRequestManager,
      activeChurchResolver,
      sessionGateway,
    }),
    new SwapRequestListController({
      swapRequestListManager,
      swapRequestManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
  ];
}
