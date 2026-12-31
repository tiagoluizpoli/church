import type { AppConfig } from '@church/app-config';
import type { IOutboxDrainer } from '@lunalabs/notifications';
import type { ITimedWorkRunner } from '@lunalabs/timed-work';
import type { PaymentWebhookWiring } from '../fastify/payment-webhook.types';
import type { LocaleSettings } from '../fastify/setup.types';
import type { IBillWaiver } from '@/modules/billing/domain/contracts/application/bill-waiver';
import type { IBillingSwitchRecorder } from '@/modules/billing/domain/contracts/application/billing-switch-recorder';
import type { IInvoiceSettingsReader } from '@/modules/billing/domain/contracts/application/invoice-settings-reader';
import type { InvoiceProvider } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { OperatorAccountDeletion } from '@/modules/core/domain/contracts/application/account-deletion-manager';
import type { IChurchDeletionBilling } from '@/modules/core/domain/contracts/application/church-deletion-billing';
import type { IElapsedCycleResolver } from '@/modules/core/domain/contracts/application/elapsed-cycle-resolver';
import type { IOwnerReassigner } from '@/modules/core/domain/contracts/application/ownership-transfer-manager';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';

export interface CompositionRoot {
  controllers: FastifyController[];
  outboxDrainer: IOutboxDrainer;
  elapsedCycleResolver: IElapsedCycleResolver;
  timedWork: TimedWorkWiring;
  locale: LocaleSettings;
  errorReportTunnel: AppConfig['errorReportTunnel'];
  /** The one reporter: the request error handler and the outbox share it. */
  errorReporter: ErrorReporter;
  /** The payment seam BILLING_PROVIDER selects at startup; null when it is off. */
  paymentProvider: PaymentProvider | null;
  /** The invoice seam, chosen with the payment seam; null with none. */
  invoiceProvider: InvoiceProvider | null;
  /** The one answer to "are Service Invoices on?" (spec #1553). */
  invoiceSettings: IInvoiceSettingsReader;
  /** Run once by the server before its jobs: building the root writes nothing. */
  billingSwitch: IBillingSwitchRecorder;
  /** The provider's webhook route; null when BILLING_PROVIDER is off. */
  paymentWebhook: PaymentWebhookWiring | null;
  /** Billing's step in a whole Church's deletion (#1545 W8), in its transaction. */
  churchDeletionBilling: IChurchDeletionBilling;
  /** `operator waive`: the operator script builds the root only for it. */
  billWaiver: IBillWaiver;
  /** The error handler's session re-check, for a request whose account went. */
  sessionGateway: Pick<SessionGateway, 'lookup'>;
  /** The Platform Operator's command deletes an account with the server's own deletion. */
  operatorAccountDeletion: OperatorAccountDeletion;
  /** `operator reassign-owner`, through the server's own Ownership Transfer. */
  ownerReassigner: IOwnerReassigner;
}

/** Timed work's runner and how often its loop looks for due jobs. */
export interface TimedWorkWiring {
  runner: ITimedWorkRunner;
  pollIntervalMs: number;
}
