import type { Instant } from '@lunalabs/time';
import type { ErrorReport } from '@/shared/domain/contracts/infrastructure/error-reporter';

/**
 * What the Platform Operator must look at (spec #1553, section 5). `unknown` is
 * a live invoice at the provider with our prefix that no row of ours holds.
 */
export type InvoiceReportKind =
  | 'refused'
  | 'late'
  | 'valid-on-unpaid-bill'
  | 'two-live'
  | 'unknown';

export type InvoiceReportInput = InvoiceReportOfBills | InvoiceReportOfUnknown;

export interface InvoiceReportOfBills {
  kind: Exclude<InvoiceReportKind, 'unknown'>;
  billIds: readonly string[];
  /**
   * Reports with one time are one issue, which alerts once. The run's own time,
   * or the start of the day for what the daily check repeats until solved.
   */
  at: Instant;
}

export interface InvoiceReportOfUnknown {
  kind: 'unknown';
  /** Our references, as the provider lists them. */
  references: readonly string[];
  at: Instant;
}

export interface InvoiceReportErrorInput {
  kind: InvoiceReportKind;
}

/** How many ids one report names; its `total` counts them all. */
const MOST_NAMED = 100;

/**
 * One report for everything a run found of one kind, never one per invoice.
 * It names Bills by id only: never the payer, a refusal's text or a link.
 */
export class InvoiceReportError extends Error {
  readonly kind: InvoiceReportKind;

  constructor({ kind }: InvoiceReportErrorInput) {
    super(`Service Invoices need the Platform Operator: ${kind}.`);
    this.name = 'InvoiceReportError';
    this.kind = kind;
  }
}

/**
 * Core's privacy module keeps the context and the fingerprint only in this
 * form, and only from the server (ADR 0014).
 */
export function invoiceReport(input: InvoiceReportInput): ErrorReport {
  const { kind, at } = input;
  const ids = input.kind === 'unknown' ? input.references : input.billIds;
  const named = ids.slice(0, MOST_NAMED);
  return {
    error: new InvoiceReportError({ kind }),
    contexts: {
      // biome-ignore lint/style/useNamingConvention: tracker contexts are snake_case
      billing_invoices: {
        kind,
        total: ids.length,
        ...(kind === 'unknown' ? { references: named } : { bills: named }),
      },
    },
    fingerprint: ['billing-invoices', kind, at],
  };
}
