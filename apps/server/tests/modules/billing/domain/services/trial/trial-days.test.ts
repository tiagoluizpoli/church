import { parseCalendarDay, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import {
  chargeableFromOnTurnOn,
  trialDaysOf,
} from '@/modules/billing/domain/services/trial/trial-days';

const day = (value: string) => parseCalendarDay({ value });

describe('a Trial started at an instant', () => {
  it.each([
    // 21/12 in São Paulo: free to 19/01, across the month and year end.
    [
      '2026-12-21T15:00:00.000Z',
      'America/Sao_Paulo',
      '2027-01-19',
      '2027-01-20',
    ],
    // 02:00 UTC on 01/12 is still 30/11 in São Paulo.
    [
      '2026-12-01T02:00:00.000Z',
      'America/Sao_Paulo',
      '2026-12-29',
      '2026-12-30',
    ],
    // The same instant is already 01/12 in Tokyo, and in UTC.
    ['2026-12-01T02:00:00.000Z', 'Asia/Tokyo', '2026-12-30', '2026-12-31'],
    ['2026-12-01T02:00:00.000Z', 'UTC', '2026-12-30', '2026-12-31'],
    // February's 28 days: the Trial ends in March.
    ['2027-02-01T12:00:00.000Z', 'UTC', '2027-03-02', '2027-03-03'],
  ])('from %s in %s is free to %s and costs money from %s', (startedAt, timeZone, lastDay, chargeableFrom) => {
    expect(
      trialDaysOf({
        startedAt: parseInstant({ value: startedAt }),
        timeZone,
        trialDays: 30,
      }),
    ).toEqual({ lastDay: day(lastDay), chargeableFrom: day(chargeableFrom) });
  });
});

describe('a turn-on of a Module whose Trial exists', () => {
  const trial = {
    lastDay: day('2027-01-19'),
    chargeableFrom: day('2027-01-20'),
  };

  it.each([
    [
      'inside the Trial, it keeps costing money from the day after it',
      '2027-01-19T23:00:00.000Z',
      '2027-01-20',
    ],
    [
      'after the Trial, it costs money from that day',
      '2027-01-20T03:30:00.000Z',
      '2027-01-20',
    ],
    [
      'a month later, it costs money from that day',
      '2027-02-20T12:00:00.000Z',
      '2027-02-20',
    ],
  ])('%s', (_case, at, chargeableFrom) => {
    expect(
      chargeableFromOnTurnOn({
        trial,
        at: parseInstant({ value: at }),
        timeZone: 'America/Sao_Paulo',
      }),
    ).toEqual(day(chargeableFrom));
  });
});
