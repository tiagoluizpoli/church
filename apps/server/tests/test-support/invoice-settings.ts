import { runtimeConfiguration } from '@church/db';
import { eq } from 'drizzle-orm';
import { testDb } from '@/tests/integration/repositories/setup';

export interface StoredInvoiceSettings {
  /** Left out: no row. */
  opensOn?: unknown;
  taxValues?: unknown;
}

/** The two rows as the operator's SQL leaves them, replacing what was there. */
export async function storeInvoiceSettings({
  opensOn,
  taxValues,
}: StoredInvoiceSettings): Promise<void> {
  const rows = [
    { code: 'billing_invoices_from', value: opensOn },
    { code: 'billing_invoice_tax_values', value: taxValues },
  ];
  for (const { code, value } of rows) {
    await testDb
      .delete(runtimeConfiguration)
      .where(eq(runtimeConfiguration.code, code));
    if (value !== undefined) {
      await testDb.insert(runtimeConfiguration).values({ code, value });
    }
  }
}
