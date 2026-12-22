import {
  addCalendarMonths,
  type CalendarDay,
  type CalendarDayComparisonInput,
  calendarDayBounds,
  calendarDaysBetween,
  compareCalendarDays,
  compareInstants,
  firstOfMonth,
  today,
} from '@lunalabs/time';
import { memberRangeOf } from '../pricing/member-range';
import type {
  FirstBillOnInput,
  NextBill,
  NextBillLine,
  NextBillNote,
  NextBillOfInput,
  PriceOnInput,
} from './next-bill.types';
import { proRate } from './pro-rating';

/** Every Bill falls due on this day of the month it covers (#1305). */
export const BILL_DUE_DAY = 10;

/** Whether `left` comes before `right`. */
function isBefore(days: CalendarDayComparisonInput): boolean {
  return compareCalendarDays(days) < 0;
}

/** The latest row in effect at `at`: the rows come by effective-from, then by id. */
function priceOn({ prices, module, memberRange, at }: PriceOnInput) {
  return prices.findLast(
    (row) =>
      row.module === module &&
      row.memberRange === memberRange &&
      compareInstants({ left: row.effectiveFrom, right: at }) <= 0,
  )?.priceReais;
}

/** The issue date of the first Bill that charges a Module: the 1st on or after the day it costs money from. */
export function firstBillOnOf({
  chargeableFrom,
}: FirstBillOnInput): CalendarDay {
  return firstOfMonth({ day: chargeableFrom }) === chargeableFrom
    ? chargeableFrom
    : addCalendarMonths({ day: chargeableFrom, months: 1 });
}

/**
 * The Bill a Church gets on the 1st of next month in its time zone, as its
 * Modules stand at `at` (spec #1550, section 3): a full line per Module on and
 * past its Trial on the 1st, a pro-rated line for this month's rest to one
 * that started costing money after this month's 1st, no full line while a
 * turn-off waits, and a note for a Trial that runs past the 1st. Every line is
 * priced at this month's Range, as in effect on the issue date.
 */
export function nextBillOf({
  at,
  timeZone,
  memberCount,
  modules,
  prices,
}: NextBillOfInput): NextBill {
  const thisMonth = firstOfMonth({ day: today({ instant: at, timeZone }) });
  const issuedOn = addCalendarMonths({ day: thisMonth, months: 1 });
  const issuedAt = calendarDayBounds({ day: issuedOn, timeZone }).start;
  const monthDays = calendarDaysBetween({
    start: issuedOn,
    end: addCalendarMonths({ day: issuedOn, months: 1 }),
  });
  const memberRange = memberRangeOf({ count: memberCount });
  const lines: NextBillLine[] = [];
  const notes: NextBillNote[] = [];
  for (const state of modules) {
    const { module, isOn, offAppliesNotBefore, chargeableFrom } = state;
    if (!isOn || chargeableFrom === null) continue;
    if (isBefore({ left: issuedOn, right: chargeableFrom })) {
      if (offAppliesNotBefore !== null) continue;
      const firstBillOn = firstBillOnOf({ chargeableFrom });
      notes.push({ module, chargeableFrom, firstBillOn });
      continue;
    }
    const unitPriceReais = priceOn({
      prices,
      module,
      memberRange: memberRange.position,
      at: issuedAt,
    });
    // shortcut: a Range with no price yields no line; every Range of Scheduling has one.
    if (unitPriceReais === undefined) continue;
    const offDay =
      offAppliesNotBefore && today({ instant: offAppliesNotBefore, timeZone });
    // Charged since this month's 1st, it was in this month's Bill already.
    const startedThisMonth =
      isBefore({ left: thisMonth, right: chargeableFrom }) &&
      isBefore({ left: chargeableFrom, right: issuedOn });
    if (
      startedThisMonth &&
      (offDay === null || isBefore({ left: chargeableFrom, right: offDay }))
    ) {
      const { days, amountCentavos } = proRate({
        priceReais: unitPriceReais,
        from: chargeableFrom,
      });
      lines.push({
        module,
        kind: 'pro-rated',
        days,
        unitPriceReais,
        amountCentavos,
      });
    }
    if (offAppliesNotBefore !== null) continue;
    lines.push({
      module,
      kind: 'full',
      days: monthDays,
      unitPriceReais,
      amountCentavos: unitPriceReais * 100,
    });
  }
  const dueOn = `${issuedOn.slice(0, 8)}${String(BILL_DUE_DAY).padStart(2, '0')}`;
  return {
    issuedOn,
    dueOn: dueOn as CalendarDay,
    memberCount,
    memberRange,
    lines,
    notes,
    totalCentavos: lines.reduce((sum, line) => sum + line.amountCentavos, 0),
  };
}
