import { bill, serviceInvoice } from '@church/db';
import { toDateColumn } from '@lunalabs/time';
import { inArray, type SQL, sql } from 'drizzle-orm';
import type { BillQualifiesForInvoiceInput } from './invoice-conditions.types';

/**
 * A Bill's invoice comes first among its rows: the live one (waiting, sent or
 * authorised; the index allows one), else the newest. An older row can turn
 * live again beside a newer dead one.
 */
export const BILL_INVOICE_FIRST: SQL = sql`${inArray(serviceInvoice.state, ['waiting', 'sent', 'authorised'])} desc, ${serviceInvoice.createdAt} desc, ${serviceInvoice.id} desc`;

/** The row that is the Bill's invoice, for a query that reads `bill`. */
export const BILL_INVOICE_ID: SQL = sql`(
  select ${serviceInvoice.id} from ${serviceInvoice}
  where ${serviceInvoice.billId} = ${bill.id}
  order by ${BILL_INVOICE_FIRST}
  limit 1
)`;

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
