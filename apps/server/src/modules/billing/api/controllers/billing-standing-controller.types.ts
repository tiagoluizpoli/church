import type { IBillingStanding } from '@/modules/billing/domain/contracts/application/billing-standing';
import type { BillingPermissionQuestion } from '@/modules/billing/domain/permissions/billing-access';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';

export interface BillingStandingControllerDependencies {
  billingStanding: IBillingStanding;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard<BillingPermissionQuestion>;
}
