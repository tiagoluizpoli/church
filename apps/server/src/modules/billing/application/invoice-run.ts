import { millisecondsBetween, now } from '@lunalabs/time';
import type {
  EachInvoiceInput,
  InvoiceRun,
  ReportInvoiceRunInput,
  StartInvoiceRunInput,
} from '../domain/contracts/application/invoice-run';
import { invoiceReport } from '../domain/errors/invoice-report-error';
import { errorNameOf } from './charge-failure-line';
import { runWithinLimit } from './limited-run';

/**
 * One run's bookkeeping. A failing row gets a line with our ids and the
 * error's class name only: the provider's message may repeat the payer.
 */
export function startInvoiceRun({
  job,
  settings,
  limitMs,
  logError,
}: StartInvoiceRunInput): InvoiceRun {
  const startedAt = now();
  const failures: unknown[] = [];
  return {
    startedAt,
    settings,
    failures,
    refusedBillIds: new Set(),
    twoLiveBillIds: new Set(),
    unknownReferences: new Set(),
    needsTaxValues: false,
    async each<Row>({ rows, nameOf, handle }: EachInvoiceInput<Row>) {
      const spentMs = millisecondsBetween({ start: startedAt, end: now() });
      await runWithinLimit<Row>({
        limitMs: limitMs - spentMs,
        after: undefined,
        list: async (after) => (after === undefined ? rows : []),
        handle: async (row) => {
          try {
            await handle(row);
          } catch (error) {
            logError(
              `[${job}] invoice failed ${nameOf(row)} error=${errorNameOf(error)}`,
            );
            failures.push(error);
          }
        },
      });
    },
  };
}

/** One report for everything the run found of a kind, never one per invoice. */
export function reportInvoiceRun({
  run,
  repeatedAt = run.startedAt,
  errorReporter,
}: ReportInvoiceRunInput): void {
  const { startedAt, refusedBillIds, twoLiveBillIds, unknownReferences } = run;
  const found = [
    { kind: 'refused', billIds: [...refusedBillIds], at: startedAt },
    { kind: 'two-live', billIds: [...twoLiveBillIds], at: repeatedAt },
  ] as const;
  for (const { kind, billIds, at } of found) {
    if (billIds.length === 0) continue;
    errorReporter.report(invoiceReport({ kind, billIds, at }));
  }
  if (unknownReferences.size === 0) return;
  const references = [...unknownReferences];
  errorReporter.report(
    invoiceReport({ kind: 'unknown', references, at: repeatedAt }),
  );
}
