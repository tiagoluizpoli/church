import { addMinutes, compareInstants } from '@lunalabs/time';
import { INVOICE_LATE_MINUTES } from './invoice-late';
import type {
  ServiceInvoiceStanding,
  ServiceInvoiceStandingInput,
} from './service-invoice-standing.types';

/**
 * The one place a Bill's Service Invoice gets its standing for the Church
 * (spec #1553, section 9). The live try counts, else the newest. Null: the
 * Bill has no invoice and none is coming. A waiting or refused try on a Bill no
 * longer paid is no longer due one; one sent may still be held by the city.
 */
export function serviceInvoiceStandingOf({
  invoice,
  isBillPaid,
  willBeIssued,
  at,
}: ServiceInvoiceStandingInput): ServiceInvoiceStanding | null {
  if (!invoice) return willBeIssued ? 'issuing' : null;
  const { state, createdAt } = invoice;
  if (state === 'authorised') return 'ready';
  if (state === 'cancelled') return 'cancelled';
  if (!isBillPaid && state !== 'sent') return null;
  if (state === 'refused') return 'late';
  const lateFrom = addMinutes({
    instant: createdAt,
    minutes: INVOICE_LATE_MINUTES,
  });
  return compareInstants({ left: at, right: lateFrom }) < 0
    ? 'issuing'
    : 'late';
}
