import type { BuildControllersInput } from './build-controllers.types';
import { inboxKinds } from './notification-kinds';
import { permissionCatalog } from './permission-catalog';
import { BillPaymentController } from '@/modules/billing/api/controllers/bill-payment-controller';
import { BillingController } from '@/modules/billing/api/controllers/billing-controller';
import { BillingProfileController } from '@/modules/billing/api/controllers/billing-profile-controller';
import { BillingStandingController } from '@/modules/billing/api/controllers/billing-standing-controller';
import { NextBillController } from '@/modules/billing/api/controllers/next-bill-controller';
import { PixAutomaticController } from '@/modules/billing/api/controllers/pix-automatic-controller';
import { ServiceInvoiceController } from '@/modules/billing/api/controllers/service-invoice-controller';
import { AccountController } from '@/modules/core/api/controllers/account-controller';
import { ActiveChurchController } from '@/modules/core/api/controllers/active-church-controller';
import { CallerCapabilitiesController } from '@/modules/core/api/controllers/caller-capabilities-controller';
import { ChurchInvitationRedemptionController } from '@/modules/core/api/controllers/church-invitation-redemption-controller';
import { ChurchModulesController } from '@/modules/core/api/controllers/church-modules-controller';
import { ChurchSettingsController } from '@/modules/core/api/controllers/church-settings-controller';
import { CycleAdminController } from '@/modules/core/api/controllers/cycle-admin-controller';
import { EventTemplateAdminController } from '@/modules/core/api/controllers/event-template-admin-controller';
import { EventTimeBlockAdminController } from '@/modules/core/api/controllers/event-time-block-admin-controller';
import { InvitationController } from '@/modules/core/api/controllers/invitation-controller';
import { MinistryController } from '@/modules/core/api/controllers/ministry-controller';
import { MinistryInvitationRedemptionController } from '@/modules/core/api/controllers/ministry-invitation-redemption-controller';
import { MinistryMembersController } from '@/modules/core/api/controllers/ministry-members-controller';
import { MinistryRoleController } from '@/modules/core/api/controllers/ministry-role-controller';
import { NotificationController } from '@/modules/core/api/controllers/notification-controller';
import { PeopleController } from '@/modules/core/api/controllers/people-controller';
import { PlanningEventAdminController } from '@/modules/core/api/controllers/planning-event-admin-controller';
import { PublicChurchProfileController } from '@/modules/core/api/controllers/public-church-profile-controller';
import { RedemptionDebugController } from '@/modules/core/api/controllers/redemption-debug-controller';
import { SectorController } from '@/modules/core/api/controllers/sector-controller';
import { VolunteerController } from '@/modules/core/api/controllers/volunteer-controller';
import { VolunteerTransferController } from '@/modules/core/api/controllers/volunteer-transfer-controller';
import { callerCapabilitiesSchema } from '@/modules/core/api/dtos/caller-capabilities.dto';
import { memberNotificationSchemas } from '@/modules/core/api/dtos/member-notification.dto';
import { AssignCycleController } from '@/modules/scheduling/api/controllers/assign-cycle-controller';
import { AssignStaffingController } from '@/modules/scheduling/api/controllers/assign-staffing-controller';
import { EventGroupController } from '@/modules/scheduling/api/controllers/event-group-controller';
import { MinistryAdminController } from '@/modules/scheduling/api/controllers/ministry-admin-controller';
import { MinistrySchedulingController } from '@/modules/scheduling/api/controllers/ministry-scheduling-controller';
import { PrepareAvailabilityController } from '@/modules/scheduling/api/controllers/prepare-availability-controller';
import { PrepareParticipationController } from '@/modules/scheduling/api/controllers/prepare-participation-controller';
import { PrepareScheduleController } from '@/modules/scheduling/api/controllers/prepare-schedule-controller';
import { ScheduleExportController } from '@/modules/scheduling/api/controllers/schedule-export-controller';
import { SwapRequestController } from '@/modules/scheduling/api/controllers/swap-request-controller';
import { SwapRequestListController } from '@/modules/scheduling/api/controllers/swap-request-list-controller';
import { UsualSetupController } from '@/modules/scheduling/api/controllers/usual-setup-controller';
import {
  VolunteerScheduleController,
  VolunteerSchedulingController,
} from '@/modules/scheduling/api/controllers/volunteer-schedule-controller';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';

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
    accountDeletionManager,
    accountPhotoManager,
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
    billingProfileManager,
    billingStanding,
    ministryMembershipManager,
  },
  services: { webShell, sessionGateway },
  auth: { authorityGuard, activeChurchResolver },
  billingPayments,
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
    new ChurchModulesController({
      churchModuleManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new NextBillController({
      nextBillPreviewer,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new BillingController({
      billingReader,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new BillPaymentController({
      billPaymentReader: billingPayments?.billPaymentReader ?? null,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new ServiceInvoiceController({
      billInvoiceReader,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new BillingProfileController({
      billingProfileManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new BillingStandingController({
      billingStanding,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new PixAutomaticController({
      pixAutomaticManager: billingPayments?.pixAutomaticManager ?? null,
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
    new MinistrySchedulingController({
      ministryManager,
      ministrySchedulingManager,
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
      responseSchema: callerCapabilitiesSchema({
        permissions: permissionCatalog.permissions,
      }),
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
      ownershipTransferManager,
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
    new AccountController({
      accountDeletionManager,
      accountPhotoManager,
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
      authorityGuard,
      memberNotifications,
    }),
    new VolunteerSchedulingController({
      volunteerManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new VolunteerScheduleController({
      volunteerManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
    }),
    new SwapRequestController({
      swapRequestManager,
      activeChurchResolver,
      sessionGateway,
      authorityGuard,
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
