import type { AppConfig } from '@church/app-config';
import type { IPaymentApplier } from '@/modules/billing/domain/contracts/application/payment-applier';
import type { IPixAutomaticManager } from '@/modules/billing/domain/contracts/application/pix-automatic-manager';
import type {
  PaymentHintRepository,
  StoredPaymentHint,
} from '@/modules/billing/domain/contracts/infrastructure/payment-hint.repository';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';

export interface ProcessPaymentEventsJobDependencies {
  paymentProvider: Pick<PaymentProvider, 'provider' | 'getCharge'>;
  paymentHintRepository: Pick<
    PaymentHintRepository,
    'listUnprocessed' | 'markProcessed'
  >;
  paymentApplier: IPaymentApplier;
  /** An authorization's hint reads it again through here. */
  pixAutomaticManager: Pick<IPixAutomaticManager, 'refreshAuthorization'>;
  policy: Pick<
    AppConfig['billing'],
    'processPaymentEventsIntervalMs' | 'providerRunLimitMs'
  >;
}

export interface ApplyHintInput {
  hint: StoredPaymentHint;
}
