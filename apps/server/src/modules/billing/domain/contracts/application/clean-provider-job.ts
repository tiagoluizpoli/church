import type { AppConfig } from '@church/app-config';
import type { IPaymentApplier } from '@/modules/billing/domain/contracts/application/payment-applier';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type {
  ProviderCleanUpKind,
  ProviderCleanUpRepository,
} from '@/modules/billing/domain/contracts/infrastructure/provider-clean-up.repository';

export interface CleanProviderJobDependencies {
  paymentProvider: Pick<
    PaymentProvider,
    | 'provider'
    | 'deleteCustomer'
    | 'cancelAuthorization'
    | 'findChurchCustomers'
  >;
  /** A charge is cancelled through here: "already paid" applies its state. */
  paymentApplier: Pick<IPaymentApplier, 'cancel'>;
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
  /** The authorization's or the charge's reference, or the deleted Church's id. */
  reference: string;
}
