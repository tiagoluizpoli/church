import type {
  BillingPayments,
  BuildBillingPaymentsInput,
} from './build-billing-payments.types';
import { BillCharger } from '@/modules/billing/application/bill-charger';
import { BillPaymentReader } from '@/modules/billing/application/bill-payment-reader';
import { CleanProviderJob } from '@/modules/billing/application/clean-provider-job';
import { CreateChargesJob } from '@/modules/billing/application/create-charges-job';
import { PaymentApplier } from '@/modules/billing/application/payment-applier';
import { PaymentHintRecorder } from '@/modules/billing/application/payment-hint-recorder';
import { ProcessPaymentEventsJob } from '@/modules/billing/application/process-payment-events-job';
import { ReconcilePaymentsJob } from '@/modules/billing/application/reconcile-payments-job';

/**
 * Billing's payment side, built only with a payment provider: with
 * `BILLING_PROVIDER=off` no Bill is issued, so nothing is charged, and its
 * jobs don't run (a clean-up row waits for a provider).
 */
export function buildBillingPayments({
  config,
  paymentProvider,
  repositories,
  services,
  logError,
}: BuildBillingPaymentsInput): BillingPayments {
  const {
    chargeRepository,
    paymentHintRepository,
    providerCleanUpRepository,
    unitOfWork,
  } = repositories;
  const { errorReporter } = services;
  const policy = config.billing;
  const paymentApplier = new PaymentApplier({
    paymentProvider,
    chargeRepository,
    unitOfWork,
    errorReporter,
  });
  const billCharger = new BillCharger({
    paymentProvider,
    chargeRepository,
    paymentApplier,
    unitOfWork,
  });
  return {
    paymentApplier,
    billCharger,
    billPaymentReader: new BillPaymentReader({
      paymentProvider,
      chargeRepository,
      billCharger,
      paymentApplier,
    }),
    paymentHintRecorder: new PaymentHintRecorder({
      paymentProvider,
      paymentHintRepository,
    }),
    jobs: [
      new CreateChargesJob({
        paymentProvider,
        chargeRepository,
        billCharger,
        policy,
        logError,
      }),
      new ProcessPaymentEventsJob({
        paymentProvider,
        paymentHintRepository,
        paymentApplier,
        policy,
      }),
      new ReconcilePaymentsJob({
        paymentProvider,
        chargeRepository,
        billCharger,
        paymentApplier,
        policy,
        logError,
      }),
      new CleanProviderJob({
        paymentProvider,
        providerCleanUpRepository,
        policy,
      }),
    ],
  };
}
