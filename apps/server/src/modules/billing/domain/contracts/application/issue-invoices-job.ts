import type { AppConfig } from '@church/app-config';
import type { LogError } from './charge-failure-line';
import type { IInvoiceFollower } from './invoice-follower';
import type { IInvoiceSender } from './invoice-sender';
import type { IInvoiceSettingsReader } from './invoice-settings-reader';
import type { ServiceInvoiceRepository } from '@/modules/billing/domain/contracts/infrastructure/service-invoice.repository';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';

export interface IssueInvoicesJobDependencies {
  invoiceSettings: IInvoiceSettingsReader;
  invoiceSender: IInvoiceSender;
  invoiceFollower: IInvoiceFollower;
  serviceInvoiceRepository: Pick<
    ServiceInvoiceRepository,
    'listValidOnUnpaidBills' | 'markUnpaidReported'
  >;
  errorReporter: ErrorReporter;
  policy: Pick<
    AppConfig['billing'],
    'issueInvoicesIntervalMs' | 'providerRunLimitMs'
  >;
  /** One line for each failing row, never payer data or the provider's message. */
  logError: LogError;
}
