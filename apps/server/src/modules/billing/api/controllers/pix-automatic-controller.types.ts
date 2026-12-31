import type { IPixAutomaticManager } from '@/modules/billing/domain/contracts/application/pix-automatic-manager';
import type { BillingPermissionQuestion } from '@/modules/billing/domain/permissions/billing-access';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';

export interface PixAutomaticControllerDependencies {
  /** Null with `BILLING_PROVIDER=off`: Pix Automático is off. */
  pixAutomaticManager: IPixAutomaticManager | null;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard<BillingPermissionQuestion>;
}
