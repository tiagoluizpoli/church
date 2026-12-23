import type { AppConfig } from '@church/app-config';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { ProviderCleanUpRepository } from '@/modules/billing/domain/contracts/infrastructure/provider-clean-up.repository';

export interface CleanProviderJobDependencies {
  paymentProvider: Pick<PaymentProvider, 'provider' | 'deleteCustomer'>;
  providerCleanUpRepository: Pick<
    ProviderCleanUpRepository,
    'listCleanUps' | 'removeCleanUp'
  >;
  policy: Pick<AppConfig['billing'], 'cleanProviderIntervalMs'>;
}
