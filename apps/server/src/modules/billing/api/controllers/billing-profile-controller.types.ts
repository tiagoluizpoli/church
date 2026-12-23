import type { BillingProfileRead } from '@/modules/billing/domain/billing-profile';
import type { IBillingProfileManager } from '@/modules/billing/domain/contracts/application/billing-profile-manager';
import type { BillingPermissionQuestion } from '@/modules/billing/domain/permissions/billing-access';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';

export interface BillingProfileControllerDependencies {
  billingProfileManager: IBillingProfileManager;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard<BillingPermissionQuestion>;
}

export interface ResponseOfInput {
  read: BillingProfileRead;
  /** The Church has a paid Module on: Modules the caller's membership read lists. */
  paidModuleOn: boolean;
}
