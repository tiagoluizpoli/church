import type { AppConfig } from '@church/app-config';
import type { IPaymentApplier } from '@/modules/billing/domain/contracts/application/payment-applier';
import type { PaymentHintRepository } from '@/modules/billing/domain/contracts/infrastructure/payment-hint.repository';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';

export interface ProcessPaymentEventsJobDependencies {
  paymentProvider: Pick<PaymentProvider, 'provider' | 'getCharge'>;
  paymentHintRepository: Pick<
    PaymentHintRepository,
    'listUnprocessed' | 'markProcessed'
  >;
  paymentApplier: IPaymentApplier;
  policy: Pick<AppConfig['billing'], 'processPaymentEventsIntervalMs'>;
}
