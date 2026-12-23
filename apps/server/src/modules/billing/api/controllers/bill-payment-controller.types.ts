import type { IBillPaymentReader } from '@/modules/billing/domain/contracts/application/bill-payment-reader';
import type { BillingPermissionQuestion } from '@/modules/billing/domain/permissions/billing-access';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';

export interface BillPaymentControllerDependencies {
  /** Null with `BILLING_PROVIDER=off`: no Bill can be paid. */
  billPaymentReader: IBillPaymentReader | null;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard<BillingPermissionQuestion>;
}
