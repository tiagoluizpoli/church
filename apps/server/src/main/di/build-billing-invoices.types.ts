import type { TimedJob } from '@lunalabs/timed-work';
import type { Repositories } from './build-repositories.types';
import type { Services } from './build-services.types';
import type { CompositionRootDependencies } from './dependencies.types';
import type { LogError } from '@/modules/billing/domain/contracts/application/charge-failure-line';
import type { IInvoiceSettingsReader } from '@/modules/billing/domain/contracts/application/invoice-settings-reader';
import type { InvoiceProvider } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';

export interface BuildBillingInvoicesInput {
  config: Pick<CompositionRootDependencies['config'], 'billing'>;
  /** The invoice seam; with none, none of this is built. */
  invoiceProvider: InvoiceProvider;
  invoiceSettings: IInvoiceSettingsReader;
  repositories: Pick<
    Repositories,
    'serviceInvoiceRepository' | 'billingProfileRepository' | 'unitOfWork'
  >;
  services: Pick<Services, 'errorReporter'>;
  /** The jobs' line for each invoice that fails. */
  logError: LogError;
}

/** Issuing and following Service Invoices (spec #1553, section 5). */
export interface BillingInvoices {
  /** `billing.issue-invoices`, `.check-invoices`. */
  jobs: TimedJob[];
}
