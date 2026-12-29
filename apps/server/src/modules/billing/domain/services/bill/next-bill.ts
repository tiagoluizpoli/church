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
  type Instant,
  today,
} from '@lunalabs/time';
import { BillPriceMissingError } from '../../errors/bill-price-missing-error';
import { memberRangeOf } from '../pricing/member-range';
import { billDueDayOf } from './bill-due-day';
import type {
  CentavosOfInput,
  FirstBillOnInput,
  HasBilledModuleOnInput,
  LockedFromOfInput,
  NextBill,
  NextBillLine,
  NextBillNote,
  NextBillOfInput,
  NoBillOfInput,
  NoBillReason,
  NoBillReasonOfInput,
  PriceOnInput,
  UncoveredFromInput,
} from './next-bill.types';
import { proRate } from './pro-rating';

/** When a Module was locked, or its waiting Lock asked; null with neither. */
export function lockedFromOf({ state }: LockedFromOfInput): Instant | null {
  return state?.lockedSince ?? state?.lockWaiting?.requestedAt ?? null;
}

const REAIS_TO_CENTAVOS = 100;

/** A whole month's list price as a Bill line's amount. */
function centavosOf({ priceReais }: CentavosOfInput): number {
  return priceReais * REAIS_TO_CENTAVOS;
}

/** Whether `left` comes before `right`. */
function isBefore(days: CalendarDayComparisonInput): boolean {
  return compareCalendarDays(days) < 0;
}

/** The latest row in effect at `at`: the rows come by effective-from, then by id. */
export function priceOn({ prices, module, memberRange, at }: PriceOnInput) {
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
 * price throws `BillPriceMissingError` (spec #1551, section 4). A Module
 * locked at `at`, or whose Lock waits, gets no full line, a pro-rated line
 * that ends the day before the Lock (O3), and a note (spec #1552, section 8).
 */
export function nextBillOf({
  at,
  timeZone,
  memberCount,
  modules,
  prices,
  billedThisMonth,
  thisMonthFree = false,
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
    const { module, isOn, offAppliesNotBefore, chargeableFrom, lockedFrom } =
      state;
    if (!isOn) continue;
    // A Lock asked later, after an outage of ours, doesn't count: the Bill stands.
    const lockDay =
      lockedFrom !== null &&
      compareInstants({ left: lockedFrom, right: at }) <= 0
        ? today({ instant: lockedFrom, timeZone })
        : null;
    if (lockDay !== null) notes.push({ module, locked: true });
    if (chargeableFrom === null) continue;
    if (isBefore({ left: issuedOn, right: chargeableFrom })) {
      if (lockDay !== null) continue;
      if (offAppliesNotBefore !== null) continue;
      const firstBillOn = firstBillOnOf({ chargeableFrom });
      notes.push({ module, chargeableFrom, firstBillOn });
      continue;
    }
    const offDay =
      offAppliesNotBefore && today({ instant: offAppliesNotBefore, timeZone });
    // A month a Courtesy left without a Bill counts as covered (spec #1554, section 4).
    const from = thisMonthFree
      ? null
      : uncoveredFrom({ module, thisMonth, chargeableFrom, billedThisMonth });
    // O3: days no Bill covers yet are charged up to the day before the Lock.
    const throughDay =
      lockDay === null ? null : addCalendarDays({ day: lockDay, days: -1 });
    // Never past a turn-off's day: the hours it waits past midnight are free.
    const proRatesFrom =
      from !== null &&
      isBefore({ left: from, right: issuedOn }) &&
      (offDay === null || isBefore({ left: from, right: offDay })) &&
      (throughDay === null || !isBefore({ left: throughDay, right: from }))
        ? from
        : null;
    const chargesFull = offAppliesNotBefore === null && lockDay === null;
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
      // The key only on an O3 line: every other line keeps its B2/B3 shape.
      const endsEarly = throughDay === null ? {} : { through: throughDay };
      const { days, amountCentavos } = proRate({
        priceReais: unitPriceReais,
        from: proRatesFrom,
        ...endsEarly,
      });
      lines.push({
        module,
        kind: 'pro-rated',
        days,
        unitPriceReais,
        amountCentavos,
        ...(throughDay === null ? {} : { throughDay }),
      });
    }
    if (!chargesFull) continue;
    lines.push({
      module,
      kind: 'full',
      days: monthDays,
      unitPriceReais,
      amountCentavos: centavosOf({ priceReais: unitPriceReais }),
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

/** Whether a paid Module is on that is billed: a locked one is on but billed no more. */
export function hasBilledModuleOn({
  modules,
  notes,
}: HasBilledModuleOnInput): boolean {
  return modules.some(
    ({ module, isOn }) =>
      isOn && !notes.some((note) => 'locked' in note && note.module === module),
  );
}

/**
 * Why the 1st will issue no Bill, by the rule `issuedBillOf` issues by: no
 * line and no paid Module billed then. Null when a Bill comes, at R$ 0 too.
 */
export function noBillReasonOf({
  bill: { lines, notes },
  modules,
  goingOff,
}: NoBillReasonOfInput): Exclude<NoBillReason, 'courtesy'> | null {
  if (lines.length > 0) return null;
  const staying = modules.filter(({ module }) => !goingOff.includes(module));
  if (hasBilledModuleOn({ modules: staying, notes })) return null;
  if (notes.some((note) => 'locked' in note)) return 'locked';
  return goingOff.length > 0 ? 'turning-off' : 'no-module';
}

/** The answer for a month a Courtesy leaves without a Bill: no line, nothing to pay. */
export function noBillOf({ issuedOn, memberCount }: NoBillOfInput): NextBill {
  return {
    issuedOn,
    dueOn: billDueDayOf({ month: issuedOn, issuedOn }),
    memberCount,
    memberRange: memberRangeOf({ count: memberCount }),
    lines: [],
    notes: [],
    totalCentavos: 0,
  };
}
