import type { AppConfig } from '@church/app-config';
import type { Instant } from '@lunalabs/time';
import type { LogError } from './charge-failure-line';
import type { IInvoiceFollower } from './invoice-follower';
import type { InvoiceRunInput } from './invoice-sender';
import type { IInvoiceSettingsReader } from './invoice-settings-reader';
import type { ServiceInvoiceRepository } from '@/modules/billing/domain/contracts/infrastructure/service-invoice.repository';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';

export interface CheckInvoicesJobDependencies {
  invoiceSettings: IInvoiceSettingsReader;
  invoiceFollower: IInvoiceFollower;
  serviceInvoiceRepository: Pick<ServiceInvoiceRepository, 'listLate'>;
  errorReporter: ErrorReporter;
  policy: Pick<
    AppConfig['billing'],
    'checkInvoicesIntervalMs' | 'providerRunLimitMs'
  >;
  /** One line for each failing row, never payer data or the provider's message. */
  logError: LogError;
}

export interface ReportLateInvoicesInput extends InvoiceRunInput {
  /** The start of the run's day in São Paulo. */
  repeatedAt: Instant;
}
