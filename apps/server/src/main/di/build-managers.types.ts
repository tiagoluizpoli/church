import type { Auth } from './build-auth.types';
import type { Repositories } from './build-repositories.types';
import type { Services } from './build-services.types';
import type { CompositionRootDependencies } from './dependencies.types';
import type { IInvoiceSettingsReader } from '@/modules/billing/domain/contracts/application/invoice-settings-reader';
import type { InvoiceProvider } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';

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
  | 'churchDeletionBilling'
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
  | 'billingReader'
  | 'billInvoiceReader'
  | 'listPriceReader'
  | 'moduleSwitchBilling'
  | 'billingNotifications'
  | 'billingProfileManager'
  | 'billIssuer'
  | 'billingStanding'
  | 'billSettler'
  | 'ownershipTransferManager'
  | 'ministryMembershipManager'
>;

export interface BuildManagersInput {
  config: CompositionRootDependencies['config'];
  overrides: Partial<CompositionRootDependencies>;
  repositories: Repositories;
  services: Services;
  auth: Auth;
  /** The payment seam; null with `BILLING_PROVIDER=off`: no Bill is issued, no month settled. */
  paymentProvider: PaymentProvider | null;
  /** The invoice seam; null with none. */
  invoiceProvider: InvoiceProvider | null;
  invoiceSettings: IInvoiceSettingsReader;
}
