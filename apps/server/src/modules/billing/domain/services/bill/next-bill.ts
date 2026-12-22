import {
  addCalendarDays,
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
import { BillPriceMissingError } from '../../errors/bill-price-missing-error';
import { memberRangeOf } from '../pricing/member-range';
import { billDueDayOf } from './bill-due-day';
import type {
  FirstBillOnInput,
  NextBill,
  NextBillLine,
  NextBillNote,
  NextBillOfInput,
  PriceOnInput,
  UncoveredFromInput,
} from './next-bill.types';
import { proRate } from './pro-rating';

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
 * The first day of this month the next Bill must charge pro-rated, or null.
 * Without this month's Billed-month row it is B2's rule: a Module that
 * started costing money after the 1st was not on this month's Bill. With one,
 * it is the later of `chargeableFrom` and the first day this month's Bill
 * doesn't cover for the Module (spec #1551, section 4).
 */
function uncoveredFrom({
  module,
  thisMonth,
  chargeableFrom,
  billedThisMonth,
}: UncoveredFromInput) {
  if (billedThisMonth === null) {
    return isBefore({ left: thisMonth, right: chargeableFrom })
      ? chargeableFrom
      : null;
  }
  const coveredThrough = billedThisMonth.lines
    .filter(
      (line) =>
        line.module === module &&
        !isBefore({ left: line.lastDay, right: thisMonth }),
    )
    .map((line) => line.lastDay)
    .reduce<CalendarDay | null>(
      (latest, day) =>
        latest === null || isBefore({ left: latest, right: day })
          ? day
          : latest,
      null,
    );
  const firstUncovered =
    coveredThrough === null
      ? thisMonth
      : addCalendarDays({ day: coveredThrough, days: 1 });
  return isBefore({ left: chargeableFrom, right: firstUncovered })
    ? firstUncovered
    : chargeableFrom;
}

/**
 * The Bill a Church gets on the 1st of next month in its time zone, as its
 * Modules stand at `at` (spec #1550, section 3): a full line per Module on and
 * past its Trial on the 1st, a pro-rated line for this month's rest to one
 * that started costing money after this month's 1st, no full line while a
 * turn-off waits, and a note for a Trial that runs past the 1st. Every line is
 * priced at this month's Range, as in effect on the issue date. Days this
 * month's issued Bill covers are never charged again, and a line with no
 * price throws `BillPriceMissingError` (spec #1551, section 4).
 */
export function nextBillOf({
  at,
  timeZone,
  memberCount,
  modules,
  prices,
  billedThisMonth,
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
    const offDay =
      offAppliesNotBefore && today({ instant: offAppliesNotBefore, timeZone });
    const from = uncoveredFrom({
      module,
      thisMonth,
      chargeableFrom,
      billedThisMonth,
    });
    // Never past a turn-off's day: the hours it waits past midnight are free.
    const proRatesFrom =
      from !== null &&
      isBefore({ left: from, right: issuedOn }) &&
      (offDay === null || isBefore({ left: from, right: offDay }))
        ? from
        : null;
    const chargesFull = offAppliesNotBefore === null;
    if (proRatesFrom === null && !chargesFull) continue;
    const unitPriceReais = priceOn({
      prices,
      module,
      memberRange: memberRange.position,
      at: issuedAt,
    });
    if (unitPriceReais === undefined) {
      throw new BillPriceMissingError({
        module,
        memberRange: memberRange.position,
      });
    }
    if (proRatesFrom !== null) {
      const { days, amountCentavos } = proRate({
        priceReais: unitPriceReais,
        from: proRatesFrom,
      });
      lines.push({
        module,
        kind: 'pro-rated',
        days,
        unitPriceReais,
        amountCentavos,
      });
    }
    if (!chargesFull) continue;
    lines.push({
      module,
      kind: 'full',
      days: monthDays,
      unitPriceReais,
      amountCentavos: unitPriceReais * 100,
    });
  }
  return {
    issuedOn,
    dueOn: billDueDayOf({ month: issuedOn, issuedOn }),
    memberCount,
    memberRange,
    lines,
    notes,
    totalCentavos: lines.reduce((sum, line) => sum + line.amountCentavos, 0),
  };
}
