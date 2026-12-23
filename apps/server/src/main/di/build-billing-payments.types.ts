import type { TimedJob } from '@lunalabs/timed-work';
import type { Repositories } from './build-repositories.types';
import type { Services } from './build-services.types';
import type { CompositionRootDependencies } from './dependencies.types';
import type { IBillCharger } from '@/modules/billing/domain/contracts/application/bill-charger';
import type { IBillPaymentReader } from '@/modules/billing/domain/contracts/application/bill-payment-reader';
import type { LogError } from '@/modules/billing/domain/contracts/application/charge-failure-line';
import type { IPaymentApplier } from '@/modules/billing/domain/contracts/application/payment-applier';
import type { IPaymentHintRecorder } from '@/modules/billing/domain/contracts/application/payment-hint-recorder';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';

export interface BuildBillingPaymentsInput {
  config: Pick<CompositionRootDependencies['config'], 'billing'>;
  /** The payment seam BILLING_PROVIDER selected; `off` builds none of this. */
  paymentProvider: PaymentProvider;
  repositories: Pick<
    Repositories,
    | 'chargeRepository'
    | 'paymentHintRepository'
    | 'providerCleanUpRepository'
    | 'unitOfWork'
  >;
  services: Pick<Services, 'errorReporter'>;
  /** The charging jobs' line for each Bill that fails. */
  logError: LogError;
}

/** Charging Bills and learning their payments (spec #1551 sections 6 and 7). */
export interface BillingPayments {
  paymentApplier: IPaymentApplier;
  billCharger: IBillCharger;
  /** `getBillPayment`. */
  billPaymentReader: IBillPaymentReader;
  /** The webhook route and the operator's `simulate-payment`. */
  paymentHintRecorder: IPaymentHintRecorder;
  /** `billing.create-charges`, `.process-payment-events`, `.reconcile-payments`, `.clean-provider`. */
  jobs: TimedJob[];
}
