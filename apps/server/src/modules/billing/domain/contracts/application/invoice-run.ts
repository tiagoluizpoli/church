import type { Instant } from '@lunalabs/time';
import type { LogError } from './charge-failure-line';
import type { InvoiceSettings } from '@/modules/billing/domain/services/invoice/invoice-settings.types';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';

export interface StartInvoiceRunInput {
  /** The Timed work job, such as `billing.issue-invoices`. */
  job: string;
  settings: InvoiceSettings;
  /** Shared by every step; each step still handles at least one row. */
  limitMs: number;
  logError: LogError;
}

export interface EachInvoiceInput<Row> {
  rows: Row[];
  /** Which one a failure's line names: ids of ours, never payer data. */
  nameOf: (row: Row) => string;
  handle: (row: Row) => Promise<void>;
}

/** What one run of an invoice job found, kept until it reports and ends. */
export interface InvoiceRun {
  readonly startedAt: Instant;
  readonly settings: InvoiceSettings;
  /** Bills whose invoice this run learnt was refused. */
  readonly refusedBillIds: Set<string>;
  /** Bills with two live invoices at the provider. */
  readonly twoLiveBillIds: Set<string>;
  /** Our references of live invoices at the provider that no row holds. */
  readonly unknownReferences: Set<string>;
  readonly failures: unknown[];
  /** An operator's row waits for tax values that are missing. */
  needsTaxValues: boolean;
  /** Row by row until the time is up; one that fails never stops the next. */
  each<Row>(input: EachInvoiceInput<Row>): Promise<void>;
}

export interface ReportInvoiceRunInput {
  run: InvoiceRun;
  /**
   * The time on the reports that every run repeats until solved; the run's own
   * by default. A refusal always has the run's: no later run finds it.
   */
  repeatedAt?: Instant;
  errorReporter: ErrorReporter;
}
