import type {
  BillingPayments,
  BuildBillingPaymentsInput,
} from './build-billing-payments.types';
import { ApplyGraceJob } from '@/modules/billing/application/apply-grace-job';
import { BillCharger } from '@/modules/billing/application/bill-charger';
import { BillMoneyNotices } from '@/modules/billing/application/bill-money-notices';
import { BillPaymentReader } from '@/modules/billing/application/bill-payment-reader';
import { CheckPixAutomaticJob } from '@/modules/billing/application/check-pix-automatic-job';
import { CleanProviderJob } from '@/modules/billing/application/clean-provider-job';
import { CreateChargesJob } from '@/modules/billing/application/create-charges-job';
import { NotifyBillsIssuedJob } from '@/modules/billing/application/notify-bills-issued-job';
import { NotifyPaymentsConfirmedJob } from '@/modules/billing/application/notify-payments-confirmed-job';
import { PaymentApplier } from '@/modules/billing/application/payment-applier';
import { PaymentHintRecorder } from '@/modules/billing/application/payment-hint-recorder';
import { PixAutomaticManager } from '@/modules/billing/application/pix-automatic-manager';
import { ProcessPaymentEventsJob } from '@/modules/billing/application/process-payment-events-job';
import { ReconcilePaymentsJob } from '@/modules/billing/application/reconcile-payments-job';
import { DbChurchIdentitySnapshotter } from '@/modules/core/application/db-church-identity-snapshotter';

/**
 * Billing's payment side, built only with a payment provider: with
 * `BILLING_PROVIDER=off` no Bill is issued, so nothing is charged, and its
 * jobs don't run (a clean-up row waits for a provider).
 */
export function buildBillingPayments({
  config,
  paymentProvider,
  invoiceProvider,
  invoiceSettings,
  repositories,
  services,
  notifications,
  billSettler,
  moduleLockCommands,
  logError,
}: BuildBillingPaymentsInput): BillingPayments {
  const {
    chargeRepository,
    paymentHintRepository,
    pixAutomaticRepository,
    providerCleanUpRepository,
    billNoticeRepository,
    billingAudienceRepository,
    churchRepository,
    graceRepository,
    platformSettingsRepository,
    churchAccessRepository,
    unitOfWork,
  } = repositories;
  const { errorReporter, objectStorage } = services;
  const policy = config.billing;
  const moneyNotices = new BillMoneyNotices({
    billNoticeRepository,
    billingAudienceRepository,
    notifications,
    churchIdentity: new DbChurchIdentitySnapshotter({
      churchRepository,
      objectStorage,
    }),
    invoiceSettings,
    policy,
  });
  const paymentApplier = new PaymentApplier({
    paymentProvider,
    chargeRepository,
    churchAccessRepository,
    billSettler,
    providerCleanUpRepository,
    unitOfWork,
    errorReporter,
    moneyNotices,
  });
  const billCharger = new BillCharger({
    paymentProvider,
    chargeRepository,
    pixAutomaticRepository,
    paymentApplier,
    providerCleanUpRepository,
    unitOfWork,
    policy,
  });
  const pixAutomaticManager = new PixAutomaticManager({
    paymentProvider,
    chargeRepository,
    pixAutomaticRepository,
    billingAudienceRepository,
    billCharger,
    paymentApplier,
    notifications,
    unitOfWork,
    errorReporter,
    policy,
  });
  return {
    moneyNotices,
    paymentApplier,
    billCharger,
    pixAutomaticManager,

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
        pixAutomaticManager,
        policy,
      }),
      new ReconcilePaymentsJob({
        paymentProvider,
        chargeRepository,
        billCharger,
        paymentApplier,
        pixAutomaticRepository,
        pixAutomaticManager,
        policy,
        logError,
      }),
      new CheckPixAutomaticJob({
        paymentProvider,
        pixAutomaticRepository,
        chargeRepository,
        billingAudienceRepository,
        billCharger,
        // #1791's: built above once it merges.
        moneyNotices,
        notifications,
        unitOfWork,
        policy,
        logError,
      }),
      new CleanProviderJob({
        paymentProvider,
        paymentApplier,
        providerCleanUpRepository,
        policy,
      }),
      new NotifyBillsIssuedJob({
        paymentProvider,
        billNoticeRepository,
        moneyNotices,
        unitOfWork,
        policy,
        logError,
      }),
      new NotifyPaymentsConfirmedJob({
        invoiceProvider,
        invoiceSettings,
        billNoticeRepository,
        churchAccessRepository,
        moneyNotices,
        unitOfWork,
        policy,
        logError,
      }),
      new ApplyGraceJob({
        graceRepository,
        platformSettingsRepository,
        churchAccessRepository,
        moduleLockCommands,
        moneyNotices,
        unitOfWork,
        policy,
        logError,
      }),
    ],
  };
}
