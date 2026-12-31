import type { CalendarDay } from '@lunalabs/time';
import type { StoredBillStatus } from '../bill/bill-standing.types';

export interface QualifiesForInvoiceInput {
  status: StoredBillStatus;
  totalCentavos: number;
  /** The day the payer paid, not when we learnt it. A reopened Bill keeps it. */
  paidOn: CalendarDay | null;
  /** The start date, from the invoice settings. */
  opensOn: CalendarDay;
}
