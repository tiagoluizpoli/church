import type { PaymentProviderName } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { ProviderCleanUpRepository } from '@/modules/billing/domain/contracts/infrastructure/provider-clean-up.repository';

export interface BillingChurchDeletionDependencies {
  providerCleanUpRepository: Pick<
    ProviderCleanUpRepository,
    'deleteChurchBilling'
  >;
  /**
   * The configured provider, which may hold a customer we never stored; null
   * with `BILLING_PROVIDER=off`, so nothing is queued for it.
   */
  provider: PaymentProviderName | null;
}
