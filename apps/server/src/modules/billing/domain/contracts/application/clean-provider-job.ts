import type { AppConfig } from '@church/app-config';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type {
  ProviderCleanUpKind,
  ProviderCleanUpRepository,
} from '@/modules/billing/domain/contracts/infrastructure/provider-clean-up.repository';

export interface CleanProviderJobDependencies {
  paymentProvider: Pick<
    PaymentProvider,
    'provider' | 'deleteCustomer' | 'cancelAuthorization'
  >;
  providerCleanUpRepository: Pick<
    ProviderCleanUpRepository,
    'listCleanUps' | 'removeCleanUp'
  >;
  policy: Pick<AppConfig['billing'], 'cleanProviderIntervalMs'>;
}

export interface CleanUpKindInput {
  kind: ProviderCleanUpKind;
  /** Each failure, so one row never stops the others. */
  failures: unknown[];
}

export interface CleanUpCallInput {
  kind: ProviderCleanUpKind;
  /** The customer's or the authorization's reference at the provider. */
  reference: string;
}
