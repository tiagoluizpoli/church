import { addCalendarDays, compareCalendarDays } from '@lunalabs/time';
import { stands } from '../payment/charge-payment';
import type {
  ReviewLine,
  ReviewLinesOfInput,
  StandingCentavosInput,
} from './review.types';

/** How long a partial refund stays listed. */
export const PARTIAL_REFUND_LISTED_DAYS = 90;

/** What each standing charge holds: its amount less what was partly refunded. */
function standingCentavosOf({ payments }: StandingCentavosInput): number[] {
  const chargeIds = new Set(payments.map(({ chargeId }) => chargeId));
  return [...chargeIds].flatMap((chargeId) => {
    const mine = payments.filter((payment) => payment.chargeId === chargeId);
    if (!stands({ payments: mine })) return [];
    const paid = mine.find(
      ({ kind }) => kind === 'paid' || kind === 'paid-twice',
    );
    const returned = mine
      .filter(({ kind }) => kind === 'partial-refund')
      .reduce((sum, { amountCentavos }) => sum + amountCentavos, 0);
    return [(paid?.amountCentavos ?? 0) - returned];
  });
}

/**
 * The `billing-status` Review of one Bill (spec #1554, section 7): money paid
 * twice or on a waived Bill and not refunded yet, and recent partial refunds.
 */
export function reviewLinesOf({
  bill,
  today,
}: ReviewLinesOfInput): ReviewLine[] {
  const { month, status, forgivenReason, totalCentavos, payments } = bill;
  const lines: ReviewLine[] = [];
  const standing = standingCentavosOf({ payments });
  const held = standing.reduce((sum, centavos) => sum + centavos, 0);
  if (status === 'forgiven') {
    if (forgivenReason === 'waived' && held > 0) {
      lines.push({ kind: 'paid-after-waiver', month, amountCentavos: held });
    }
  } else if (standing.length > 1 && held > totalCentavos) {
    const amountCentavos = held - totalCentavos;
    lines.push({ kind: 'paid-twice', month, amountCentavos });
  }
  const since = addCalendarDays({
    day: today,
    days: -PARTIAL_REFUND_LISTED_DAYS,
  });
  for (const { kind, amountCentavos, happenedOn } of payments) {
    if (kind !== 'partial-refund') continue;
    if (compareCalendarDays({ left: happenedOn, right: since }) < 0) continue;
    lines.push({
      kind: 'partial-refund',
      month,
      amountCentavos,
      refundedOn: happenedOn,
    });
  }
  return lines;
}
