import type { AppConfig } from '@church/app-config';
import type { IBillCharger } from '@/modules/billing/domain/contracts/application/bill-charger';
import type { LogError } from '@/modules/billing/domain/contracts/application/charge-failure-line';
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
  /** One line for each Bill it fails to charge, as billing.create-charges. */
  logError: LogError;
}

export interface ReconcileStepInput {
  /** Each failure, so one Bill never stops the others. */
  failures: unknown[];
}
