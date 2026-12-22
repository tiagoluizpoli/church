import {
  addCalendarMonths,
  calendarDaysBetween,
  firstOfMonth,
} from '@lunalabs/time';
import type { ProRated, ProRateInput } from './pro-rating.types';

/**
 * The swappable pro-rating rule (#1305): a Module costing money from day d of
 * a month of D days pays price × (D − d + 1) / D, in whole centavos rounded
 * half-up. Applied per line, never to a total.
 */
export function proRate({ priceReais, from }: ProRateInput): ProRated {
  const nextMonth = addCalendarMonths({ day: from, months: 1 });
  const monthDays = calendarDaysBetween({
    start: firstOfMonth({ day: from }),
    end: nextMonth,
  });
  const days = calendarDaysBetween({ start: from, end: nextMonth });
  const scaled = priceReais * 100 * days;
  // Integer half-up: no float ever reaches a centavo.
  const amountCentavos = Math.floor((2 * scaled + monthDays) / (2 * monthDays));
  return { days, amountCentavos };
}
