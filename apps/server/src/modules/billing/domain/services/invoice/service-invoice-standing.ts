import { addMinutes, compareInstants } from '@lunalabs/time';
import type {
  ServiceInvoiceStanding,
  ServiceInvoiceStandingInput,
} from './service-invoice-standing.types';

/** An invoice not authorised this long after its row was made is late: 24 h. */
export const SERVICE_INVOICE_LATE_AFTER_MINUTES = 24 * 60;

/**
 * The one place a Bill's Service Invoice gets its standing for the Church
 * (spec #1553, section 9). The newest try counts. Null: the Bill has no
 * invoice and none is coming. A waiting or refused try on a Bill no longer
 * paid is no longer due one; one sent may still be held by the city.
 */
export function serviceInvoiceStandingOf({
  newest,
  isBillPaid,
  willBeIssued,
  at,
}: ServiceInvoiceStandingInput): ServiceInvoiceStanding | null {
  if (!newest) return willBeIssued ? 'issuing' : null;
  const { state, createdAt } = newest;
  if (state === 'authorised') return 'ready';
  if (state === 'cancelled') return 'cancelled';
  if (!isBillPaid && state !== 'sent') return null;
  if (state === 'refused') return 'late';
  const lateFrom = addMinutes({
    instant: createdAt,
    minutes: SERVICE_INVOICE_LATE_AFTER_MINUTES,
  });
  return compareInstants({ left: at, right: lateFrom }) < 0
    ? 'issuing'
    : 'late';
}
