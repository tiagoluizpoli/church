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
  line: { kind, days },
  month,
}: LineDaysOfInput): LineDays {
  if (kind === 'full') {
    return {
      firstDay: month,
      lastDay: addCalendarDays({ day: month, days: days - 1 }),
    };
  }
  return {
    firstDay: addCalendarDays({ day: month, days: -days }),
    lastDay: addCalendarDays({ day: month, days: -1 }),
  };
}

/**
 * The Bill to store for a month, or null when there is none: no line and no
 * paid Module on (spec #1551, section 4). R$ 0 is `nothing-to-pay`. Due on the
 * 10th, or nine days after a late issue.
 */
export function issuedBillOf({
  bill,
  issuedAt,
  timeZone,
  hasPaidModuleOn,
  churchName,
  payer,
}: IssuedBillOfInput): IssuedBill | null {
  const { issuedOn: month, lines, totalCentavos } = bill;
  if (lines.length === 0 && !hasPaidModuleOn) return null;
  const issuedOn = today({ instant: issuedAt, timeZone });
  return {
    month,
    issuedAt,
    dueOn: billDueDayOf({ month, issuedOn }),
    memberCount: bill.memberCount,
    memberRange: bill.memberRange,
    lines: lines.map((line) => ({ ...line, ...lineDaysOf({ line, month }) })),
    totalCentavos,
    churchName,
    payer,
    status: totalCentavos === 0 ? 'nothing-to-pay' : 'unpaid',
  };
}
