import type { AppConfig } from '@church/app-config';
import type { IBillCharger } from '@/modules/billing/domain/contracts/application/bill-charger';
import type { IPaymentApplier } from '@/modules/billing/domain/contracts/application/payment-applier';
import type { ChargeRepository } from '@/modules/billing/domain/contracts/infrastructure/charge.repository';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';

export interface ReconcilePaymentsJobDependencies {
  paymentProvider: PaymentProvider;
  chargeRepository: Pick<
    ChargeRepository,
    'listPayableCharges' | 'listChargeableBills'
  >;
  billCharger: IBillCharger;
  paymentApplier: IPaymentApplier;
  policy: Pick<
    AppConfig['billing'],
    'reconcileIntervalMs' | 'reconcileReversalDays'
  >;
}

export interface ReconcileStepInput {
  /** Each failure, so one Bill never stops the others. */
  failures: unknown[];
}
