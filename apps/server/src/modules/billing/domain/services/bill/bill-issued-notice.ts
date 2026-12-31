import { addMilliseconds, compareInstants } from '@lunalabs/time';
import type {
  BillIssuedLink,
  BillIssuedStep,
  BillIssuedStepInput,
  SendsMoneyNoticesInput,
} from './bill-issued-notice.types';

const HOUR_MS = 60 * 60 * 1000;

/**
 * A Bill causes money notices only while it has a Church (Q24) and costs
 * something: a R$ 0 Bill sends nothing, and a forgiven one is never unpaid (N1).
 */
export function sendsMoneyNotices({ bill }: SendsMoneyNoticesInput): boolean {
  return bill.churchId !== null && bill.totalCentavos > 0;
}

/**
 * The "Bill issued" step (spec #1551 section 9): told once its charge exists,
 * at once with no Billing Profile, or without the link after the fallback
 * hours; the billing email only once the charge exists.
 */
export function billIssuedStep({
  bill,
  at,
  fallbackHours,
}: BillIssuedStepInput): BillIssuedStep {
  if (!sendsMoneyNotices({ bill }) || bill.status !== 'unpaid') {
    return { tell: null, email: false };
  }
  return {
    tell: bill.toldAt === null ? linkOf({ bill, at, fallbackHours }) : null,
    email: bill.emailedAt === null && bill.hasCharge,
  };
}

/** Which notice is due for a Bill not told yet; null while it waits for its charge. */
function linkOf({
  bill,
  at,
  fallbackHours,
}: BillIssuedStepInput): BillIssuedLink | null {
  if (bill.hasCharge) return 'ready';
  if (!bill.hadPayer) return 'no-profile';
  const fallbackAt = addMilliseconds({
    instant: bill.issuedAt,
    milliseconds: fallbackHours * HOUR_MS,
  });
  return compareInstants({ left: at, right: fallbackAt }) >= 0 ? 'later' : null;
}
