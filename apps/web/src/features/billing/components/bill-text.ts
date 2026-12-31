import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  formatDayAndMonth,
  formatMonthYear,
  isDayBeforeToday,
  now,
  parseCalendarDay,
} from '@lunalabs/time';
import type {
  BillLineTextInput,
  BillPastDueInput,
  BillStanding,
} from './bills.types';

/** "novembro de 2026": the month a Bill covers. */
export const billMonth = (month: string) =>
  formatMonthYear({
    day: parseCalendarDay({ value: month }),
    locale: getLocale(),
  });

/** "10/11": a Bill's issue or due day. */
export const billDay = (value: string) =>
  formatDayAndMonth({ day: parseCalendarDay({ value }) });

/** Whether a Bill's due day is over in the Church's time zone ("venceu em"). */
export const billPastDue = ({ dueOn, timeZone }: BillPastDueInput) =>
  isDayBeforeToday({
    day: parseCalendarDay({ value: dueOn }),
    instant: now(),
    timeZone,
  });

/** The month a full line covers, or the days a pro-rated one does. */
export function billLineText({ line }: BillLineTextInput): string {
  if (line.kind === 'full') {
    return m.next_bill_full({ month: billMonth(line.firstDay) });
  }
  const from = billDay(line.firstDay);
  return line.days === 1
    ? m.next_bill_pro_rated_one({ from })
    : m.next_bill_pro_rated_many({
        from,
        to: billDay(line.lastDay),
        days: line.days,
      });
}

const STANDING_TEXT: Record<BillStanding, () => string> = {
  open: m.billing_standing_open,
  overdue: m.billing_standing_overdue,
  paid: m.billing_standing_paid,
  'nothing-to-pay': m.billing_standing_nothing_to_pay,
  'no-payer': m.billing_standing_no_payer,
};

/** The status badge's words. */
export const standingText = (standing: BillStanding) =>
  STANDING_TEXT[standing]();
