import type { ProviderCleanUpRepository } from '@/modules/billing/domain/contracts/infrastructure/provider-clean-up.repository';

export interface BillingChurchDeletionDependencies {
  providerCleanUpRepository: Pick<
    ProviderCleanUpRepository,
    'deleteChurchBilling'
  >;
}
