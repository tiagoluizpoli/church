import { compareCalendarDays } from '@lunalabs/time';
import type { QualifiesForInvoiceInput } from './qualifying-bill.types';

/**
 * Whether a Bill gets a Service Invoice (spec #1553, section 3): paid now,
 * above R$ 0, by a payer who paid on or after the start date. How it was paid
 * makes no difference. `billQualifiesForInvoice` is the same rule in SQL.
 */
export function qualifiesForInvoice({
  status,
  totalCentavos,
  paidOn,
  opensOn,
}: QualifiesForInvoiceInput): boolean {
  if (status !== 'paid' || totalCentavos <= 0 || !paidOn) return false;
  return compareCalendarDays({ left: paidOn, right: opensOn }) >= 0;
}
