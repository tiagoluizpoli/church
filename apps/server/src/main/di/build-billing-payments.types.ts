import type { TimedJob } from '@lunalabs/timed-work';
import type { Repositories } from './build-repositories.types';
import type { Services } from './build-services.types';
import type { CompositionRootDependencies } from './dependencies.types';
import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { IBillCharger } from '@/modules/billing/domain/contracts/application/bill-charger';
import type { IBillMoneyNotices } from '@/modules/billing/domain/contracts/application/bill-money-notices';
import type { IBillPaymentReader } from '@/modules/billing/domain/contracts/application/bill-payment-reader';
import type { IBillSettler } from '@/modules/billing/domain/contracts/application/bill-settler';
import type { LogError } from '@/modules/billing/domain/contracts/application/charge-failure-line';
import type { IInvoiceSettingsReader } from '@/modules/billing/domain/contracts/application/invoice-settings-reader';
import type { IPaymentApplier } from '@/modules/billing/domain/contracts/application/payment-applier';
import type { IPaymentHintRecorder } from '@/modules/billing/domain/contracts/application/payment-hint-recorder';
import type { IPixAutomaticManager } from '@/modules/billing/domain/contracts/application/pix-automatic-manager';
import type { InvoiceProvider } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { ModuleLockCommands } from '@/modules/core/domain/contracts/application/church-module-manager';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';

export interface BuildBillingPaymentsInput {
  config: Pick<CompositionRootDependencies['config'], 'billing'>;
  /** The payment seam BILLING_PROVIDER selected; `off` builds none of this. */
  paymentProvider: PaymentProvider;
  /** Asked only for a PDF's link; null with none. */
  invoiceProvider: InvoiceProvider | null;
  /** Whether "Payment confirmed" waits for a Service Invoice. */
  invoiceSettings: IInvoiceSettingsReader;
  repositories: Pick<
    Repositories,
    | 'chargeRepository'
    | 'paymentHintRepository'
    | 'pixAutomaticRepository'
    | 'providerCleanUpRepository'
    | 'billNoticeRepository'
    | 'billingAudienceRepository'
    | 'churchRepository'
    | 'graceRepository'
    | 'platformSettingsRepository'
    | 'churchAccessRepository'
    | 'unitOfWork'
  >;
  services: Pick<Services, 'errorReporter' | 'objectStorage'>;
  /** Billing's enqueue, for the money-event Notifications and Pix Automático's. */
  notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  /** The settle step, after every payment applied. */
  billSettler: IBillSettler;
  /** Core's commands: `billing.apply-grace` asks the Lock through them. */
  moduleLockCommands: Pick<ModuleLockCommands, 'requestLock'>;
  /** The charging jobs' line for each Bill that fails. */
  logError: LogError;
}

/** Charging Bills and learning their payments (spec #1551 sections 6 and 7). */
export interface BillingPayments {
  /** The money-event Notifications; #1792 raises "payment attempt failed" through it. */
  moneyNotices: IBillMoneyNotices;
  paymentApplier: IPaymentApplier;
  billCharger: IBillCharger;
  /** `startPixAutomatic`, `cancelPixAutomatic`. */
  pixAutomaticManager: IPixAutomaticManager;
  /** `getBillPayment`. */
  billPaymentReader: IBillPaymentReader;
  /** The webhook route and the operator's `simulate-payment`. */
  paymentHintRecorder: IPaymentHintRecorder;
  /**
   * `billing.create-charges`, `.process-payment-events`,
   * `.reconcile-payments`, `.check-pix-automatic`, `.clean-provider`,
   * `.notify-bills-issued`, `.notify-payments-confirmed`, `.apply-grace`.
   */
  jobs: TimedJob[];
}
