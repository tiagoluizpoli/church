import type { CalendarDay } from '@lunalabs/time';

export interface BillQualifiesForInvoiceInput {
  /** The start date, from the invoice settings. */
  opensOn: CalendarDay;
}
