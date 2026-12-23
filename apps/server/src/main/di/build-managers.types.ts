import type { Auth } from './build-auth.types';
import type { Repositories } from './build-repositories.types';
import type { Services } from './build-services.types';
import type { CompositionRootDependencies } from './dependencies.types';

export type Managers = Pick<
  CompositionRootDependencies,
  | 'assignmentManager'
  | 'eventTemplateManager'
  | 'ministryManager'
  | 'ministryInvitationManager'
  | 'ministryRoleManager'
  | 'sectorManager'
  | 'invitationVerificationCodeManager'
  | 'redemptionManager'
  | 'volunteerTransferManager'
  | 'accountDeletionShares'
  | 'accountDeletionManager'
  | 'accountPhotoManager'
  | 'outboxDrainer'
  | 'elapsedCycleResolver'
  | 'undoWindows'
  | 'cycleManager'
  | 'planningEventManager'
  | 'volunteerHomeManager'
  | 'volunteerManager'
  | 'swapRequestManager'
  | 'swapRequestListManager'
  | 'prepareManager'
  | 'usualSetupManager'
  | 'ministrySchedulingManager'
  | 'schedulingAuthority'
  | 'scheduleBuilderReader'
  | 'assignmentProposalManager'
  | 'scheduleReadModel'
  | 'scheduleExportReader'
  | 'eventGroupManager'
  | 'schedulePublisher'
  | 'availabilityCheckManager'
  | 'activeChurchSelectionManager'
  | 'notificationManager'
  | 'invitationListManager'
  | 'peopleListManager'
  | 'ministryMembersListManager'
  | 'setupProgressManager'
  | 'churchSettingsManager'
  | 'publicChurchProfileManager'
  | 'publicEventManager'
  | 'churchAccessManager'
  | 'churchModuleManager'
  | 'nextBillPreviewer'
  | 'moduleSwitchBilling'
  | 'billingNotifications'
  | 'ownershipTransferManager'
  | 'ministryMembershipManager'
>;

export interface BuildManagersInput {
  config: CompositionRootDependencies['config'];
  overrides: Partial<CompositionRootDependencies>;
  repositories: Repositories;
  services: Services;
  auth: Auth;
}
