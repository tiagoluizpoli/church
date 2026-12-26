import { operatorAction } from '@church/db';
import { asc } from 'drizzle-orm';
import { vi } from 'vitest';
import type { PaymentProviderName } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import { runOperatorCommand } from '@/scripts/operator';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { operatorBilling } from '@/tests/test-support/operator-billing';

export const INVOICE_REASON = 'Test: first invoice, to check';

export interface OperatorAnswer {
  /** 0, or 1 for a refusal: `error` is its sentence. */
  exit: 0 | 1;
  printed: string[];
  error: string | null;
}

export interface InvoiceOperatorInput {
  argv: string[];
  /** Null: `BILLING_PROVIDER=off`. */
  invoiceProvider?: PaymentProviderName | null;
}

/** An operator command as typed on staging, with what it printed before any refusal. */
export async function invoiceOperator({
  argv,
  invoiceProvider = 'fake',
}: InvoiceOperatorInput): Promise<OperatorAnswer> {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const [command = '', ...flags] = argv;
  let error: string | null = null;
  try {
    await runOperatorCommand({
      db,
      billing: operatorBilling,
      invoiceProvider,
      argv: [command, '--environment', 'staging', ...flags],
      connected: {
        environment: 'staging',
        database: 'church_staging',
        role: 'church_staging',
      },
    });
  } catch (thrown) {
    error = thrown instanceof Error ? thrown.message : String(thrown);
  }
  const printed = log.mock.calls.flatMap(([line]) => String(line).split('\n'));
  log.mockRestore();
  return { exit: error === null ? 0 : 1, printed, error };
}

/** The invoice commands' Operator Actions, oldest first. */
export async function invoiceActions() {
  const rows = await db
    .select()
    .from(operatorAction)
    .orderBy(asc(operatorAction.at), asc(operatorAction.id));
  return rows
    .filter(({ kind }) => kind.startsWith('invoice_'))
    .map(({ kind, churchId, churchName, reason, before, after }) => ({
      kind,
      churchId,
      churchName,
      reason,
      before,
      after,
    }));
}
