import { addCalendarDays, today } from '@lunalabs/time';
import { billDueDayOf } from './bill-due-day';
import type {
  IssuedBill,
  IssuedBillOfInput,
  LineDays,
  LineDaysOfInput,
} from './issued-bill.types';

/** A full line covers its own month; a pro-rated one, the end of the month before. */
function lineDaysOf({
  line: { kind, days, throughDay },
  month,
}: LineDaysOfInput): LineDays {
  if (kind === 'full') {
    return {
      firstDay: month,
      lastDay: addCalendarDays({ day: month, days: days - 1 }),
    };
  }
  // O3: a line that ends the day before a Lock, not on the month's last day.
  const lastDay = throughDay ?? addCalendarDays({ day: month, days: -1 });
  return {
    firstDay: addCalendarDays({ day: lastDay, days: 1 - days }),
    lastDay,
  };
}

/**
 * The Bill to store for a month, or null when there is none: no line and no
 * paid Module on (spec #1551, section 4). R$ 0 is `nothing-to-pay`; below the
 * provider's minimum it is forgiven, keeping its lines and total, and gets no
 * charge (N1). Due on the 10th, or nine days after a late issue.
 */
export function issuedBillOf({
  bill,
  issuedAt,
  timeZone,
  hasPaidModuleOn,
  churchName,
  payer,
  minimumChargeCents,
}: IssuedBillOfInput): IssuedBill | null {
  const { issuedOn: month, lines, totalCentavos } = bill;
  if (lines.length === 0 && !hasPaidModuleOn) return null;
  const issuedOn = today({ instant: issuedAt, timeZone });
  const issued = {
    month,
    issuedAt,
    dueOn: billDueDayOf({ month, issuedOn }),
    memberCount: bill.memberCount,
    memberRange: bill.memberRange,
    lines: lines.map((line) => ({ ...line, ...lineDaysOf({ line, month }) })),
    totalCentavos,
    churchName,
    payer,
  };
  if (totalCentavos === 0) return { ...issued, status: 'nothing-to-pay' };
  if (totalCentavos < minimumChargeCents) {
    return { ...issued, status: 'forgiven', forgivenReason: 'below_minimum' };
  }
  return { ...issued, status: 'unpaid' };
}
