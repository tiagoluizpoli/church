import { bill } from '@church/db';
import { toDateColumn } from '@lunalabs/time';
import { type SQL, sql } from 'drizzle-orm';
import type { BillQualifiesForInvoiceInput } from './invoice-conditions.types';

/**
 * `qualifiesForInvoice` in SQL, for a query over `bill`: one table of cases
 * tests both. Always true or false, never NULL.
 */
export function billQualifiesForInvoice({
  opensOn,
}: BillQualifiesForInvoiceInput): SQL<boolean> {
  const from = sql.param(toDateColumn({ day: opensOn }), bill.paidOn);
  return sql<boolean>`(${bill.status} = 'paid' and ${bill.totalCentavos} > 0 and coalesce(${bill.paidOn} >= ${from}, false))`;
}
