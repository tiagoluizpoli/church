import {
  type CalendarDay,
  type Instant,
  parseCalendarDay,
  parseInstant,
} from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import {
  courtesyInForceAt,
  earliestCourtesyEnd,
  firstBillAfterCourtesy,
  firstBilledMonthFrom,
  freeUntil,
  getsBill,
  trialUsedByCourtesy,
  waitsForEndingNotice,
} from '@/modules/billing/domain/services/courtesy/courtesy';
import type { CourtesyPeriod } from '@/modules/billing/domain/services/courtesy/courtesy.types';

const SAO_PAULO = 'America/Sao_Paulo';
const day = (value: string): CalendarDay => parseCalendarDay({ value });
const instant = (value: string): Instant => parseInstant({ value });

/** Granted 23:00 on Wed 31/03/2027 in São Paulo, until 30/06/2027. */
const UNTIL_JUNE: CourtesyPeriod = {
  id: 'june',
  startedAt: instant('2027-04-01T02:00:00.000Z'),
  until: day('2027-06-30'),
  endingNoticeSentAt: null,
};

const inForce = (at: string, periods = [UNTIL_JUNE]) =>
  courtesyInForceAt({ periods, at: instant(at), timeZone: SAO_PAULO });

describe('a Courtesy in force at an instant', () => {
  it.each([
    ['at its start', '2027-04-01T02:00:00.000Z', true],
    ['a millisecond before it', '2027-04-01T01:59:59.999Z', false],
    // 23:59:59.999 on 30/06 in São Paulo: still its last day.
    ['at the last instant of its last day', '2027-07-01T02:59:59.999Z', true],
    ['from 00:00 on the day after', '2027-07-01T03:00:00.000Z', false],
  ])('%s: %s', (_case, at, expected) => {
    expect(inForce(at) !== null).toBe(expected);
  });

  it('is open-ended with no last day', () => {
    const open = { ...UNTIL_JUNE, until: null };
    expect(inForce('2099-01-01T00:00:00.000Z', [open])).toEqual(open);
  });

  it('is none with no period', () => {
    expect(inForce('2027-05-01T03:00:00.000Z', [])).toBeNull();
  });
});

describe('whether a month gets a Bill', () => {
  const gets = (month: string, periods = [UNTIL_JUNE]) =>
    getsBill({ periods, month: day(month), timeZone: SAO_PAULO });

  it.each([
    // Granted after 00:00 on the 1st's eve in UTC, but on 31/03 in São Paulo.
    ['April: in force at 00:00 on 01/04', '2027-04-01', false],
    ['June: in force at 00:00 on 01/06', '2027-06-01', false],
    ['July: ended at the end of 30/06', '2027-07-01', true],
    ['March: before it started', '2027-03-01', true],
  ])('%s', (_case, month, expected) => {
    expect(gets(month)).toBe(expected);
  });

  it('bills the month a Courtesy granted on the 1st after 00:00 starts in', () => {
    const late = {
      ...UNTIL_JUNE,
      // 10:00 on Mon 01/03 in São Paulo.
      startedAt: instant('2027-03-01T13:00:00.000Z'),
      until: day('2027-05-15'),
    };
    expect(gets('2027-03-01', [late])).toBe(true);
    expect(gets('2027-04-01', [late])).toBe(false);
    // In force at 01/05 00:00, though it ends mid-month.
    expect(gets('2027-05-01', [late])).toBe(false);
    expect(gets('2027-06-01', [late])).toBe(true);
  });
});

describe("a Courtesy's days", () => {
  it('ends no earlier than 30 days after the change', () => {
    expect(
      earliestCourtesyEnd({
        day: day('2027-05-10'),
        startedAt: instant('2027-05-10T13:00:00.000Z'),
        timeZone: SAO_PAULO,
      }),
    ).toBe('2027-06-09');
  });

  it.each([
    // 01/03 10:00 São Paulo is after the month's first instant: 31/03 holds no 1st.
    ['started 01/03 10:00', '2027-04-01', '2027-03-01T13:00:00.000Z'],
    ['started 01/03 00:00', '2027-03-31', '2027-03-01T03:00:00.000Z'],
    ['running since 10/02', '2027-03-31', '2027-02-10T13:00:00.000Z'],
  ])('changed on 01/03, %s: earliest end %s', (_case, earliest, startedAt) => {
    expect(
      earliestCourtesyEnd({
        day: day('2027-03-01'),
        startedAt: instant(startedAt),
        timeZone: SAO_PAULO,
      }),
    ).toBe(earliest);
  });

  it.each([
    ['2027-06-30', '2027-07-01'],
    ['2027-05-15', '2027-06-01'],
    ['2027-12-31', '2028-01-01'],
  ])('ending on %s, brings the Bills back on %s', (until, first) => {
    expect(firstBillAfterCourtesy({ day: day(until) })).toBe(first);
  });

  it.each([
    ['01/03, before it', [UNTIL_JUNE], '2027-03-01', '2027-03-01'],
    ['01/05, inside it', [UNTIL_JUNE], '2027-05-01', '2027-07-01'],
    ['01/05, open-ended', [{ ...UNTIL_JUNE, until: null }], '2027-05-01', null],
    ['01/05, with none', [], '2027-05-01', '2027-05-01'],
  ])('the first billed month from %s', (_case, periods, from, first) => {
    expect(
      firstBilledMonthFrom({ periods, month: day(from), timeZone: SAO_PAULO }),
    ).toBe(first);
  });

  it('waits for its ending notice only while in force with none sent', () => {
    const at = instant('2027-05-01T03:00:00.000Z');
    const waits = (periods: CourtesyPeriod[]) =>
      waitsForEndingNotice({ periods, at, timeZone: SAO_PAULO });
    expect(waits([UNTIL_JUNE])).toBe(true);
    expect(waits([{ ...UNTIL_JUNE, endingNoticeSentAt: at }])).toBe(false);
    expect(waits([])).toBe(false);
  });
});

describe('until when a Module is free', () => {
  /** Granted Sat 10/04/2027, its last day mid-month: Sat 15/05. */
  const UNTIL_MAY_15: CourtesyPeriod = {
    ...UNTIL_JUNE,
    startedAt: instant('2027-04-10T13:00:00.000Z'),
    until: day('2027-05-15'),
  };
  const USED = { lastDay: day('2026-01-30') };
  const until = (at: string, trial: { lastDay: CalendarDay } | null = USED) =>
    freeUntil({
      periods: [UNTIL_MAY_15],
      at: instant(at),
      timeZone: SAO_PAULO,
      trial,
    });

  it.each([
    ['before it', '2027-04-05T13:00:00.000Z', null],
    ['in force: its last day', '2027-05-10T13:00:00.000Z', '2027-05-15'],
    // 00:00 on 16/05 in São Paulo.
    [
      'once ended: the month it freed',
      '2027-05-16T03:00:00.000Z',
      '2027-05-31',
    ],
    // 23:30 on 31/05 in São Paulo, 01/06 in UTC.
    [
      'to the last instant of that month',
      '2027-06-01T02:30:00.000Z',
      '2027-05-31',
    ],
    ['from the next 1st: no longer', '2027-06-01T03:00:00.000Z', null],
  ])('%s', (_case, at, lastDay) => {
    expect(until(at)).toEqual(lastDay && { lastDay });
  });

  it('once ended, leaves a Module with no Trial, or still in it, to its Trial', () => {
    const at = '2027-05-20T13:00:00.000Z';
    expect(until(at, null)).toBeNull();
    expect(until(at, { lastDay: day('2027-05-20') })).toBeNull();
    expect(until(at, { lastDay: day('2027-05-19') })).toEqual({
      lastDay: '2027-05-31',
    });
  });
});

describe('a paid Module turned on during a Courtesy (P2)', () => {
  it('records its Trial as used: the day before the turn-on, costing money from it', () => {
    expect(
      trialUsedByCourtesy({
        // 23:30 on 20/05 in São Paulo, 21/05 in UTC.
        at: instant('2027-05-21T02:30:00.000Z'),
        timeZone: SAO_PAULO,
      }),
    ).toEqual({ lastDay: '2027-05-19', chargeableFrom: '2027-05-20' });
  });
});
