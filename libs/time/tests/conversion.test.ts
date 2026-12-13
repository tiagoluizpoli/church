import { describe, expect, it } from 'vitest';
import {
  calendarDayBounds,
  fromDate,
  fromDateColumn,
  fromTimeColumn,
  type Instant,
  InvalidTimeValueError,
  isCalendarDay,
  isDayBeforeToday,
  isInstant,
  isTimeOfDay,
  parseCalendarDay,
  parseInstant,
  parseTimeOfDay,
  toDate,
  toDateColumn,
  today,
  toInstant,
  toTimeOfDay,
} from '@/index';

interface NewYorkWallClockInput {
  day: string;
  time: string;
}

/** The Instant a New York wall clock names — the DST-observing fixture zone. */
function newYorkInstant({ day, time }: NewYorkWallClockInput): Instant {
  return toInstant({
    day: parseCalendarDay({ value: day }),
    time: parseTimeOfDay({ value: time }),
    timeZone: 'America/New_York',
  });
}

describe('toInstant', () => {
  it('resolves church-local midnight, not UTC midnight', () => {
    expect(
      toInstant({
        day: parseCalendarDay({ value: '2027-01-04' }),
        time: parseTimeOfDay({ value: '00:00' }),
        timeZone: 'America/Sao_Paulo',
      }),
    ).toBe('2027-01-04T03:00:00.000Z');
  });

  it('handles a fractional offset', () => {
    expect(
      toInstant({
        day: parseCalendarDay({ value: '2027-01-04' }),
        time: parseTimeOfDay({ value: '00:00' }),
        timeZone: 'Asia/Kolkata',
      }),
    ).toBe('2027-01-03T18:30:00.000Z');
  });

  it('follows a DST transition (America/New_York, 2027-03-14)', () => {
    expect(newYorkInstant({ day: '2027-03-13', time: '12:00' })).toBe(
      '2027-03-13T17:00:00.000Z',
    );
    expect(newYorkInstant({ day: '2027-03-15', time: '12:00' })).toBe(
      '2027-03-15T16:00:00.000Z',
    );
  });

  it('shifts a wall clock skipped by spring-forward later by the gap', () => {
    // 02:00–02:59 never happens on 2027-03-14 in New York: 02:30 → 03:30 EDT.
    expect(newYorkInstant({ day: '2027-03-14', time: '02:30' })).toBe(
      '2027-03-14T07:30:00.000Z',
    );
    expect(newYorkInstant({ day: '2027-03-14', time: '03:00' })).toBe(
      '2027-03-14T07:00:00.000Z',
    );
  });

  it('picks the earlier Instant for a wall clock repeated by fall-back', () => {
    // 01:00–01:59 happens twice on 2027-11-07 in New York: EDT wins.
    expect(newYorkInstant({ day: '2027-11-07', time: '01:30' })).toBe(
      '2027-11-07T05:30:00.000Z',
    );
    expect(newYorkInstant({ day: '2027-11-07', time: '02:00' })).toBe(
      '2027-11-07T07:00:00.000Z',
    );
  });
});

describe('today / toTimeOfDay', () => {
  const lateEvening = parseInstant({ value: '2027-01-05T02:00:00.000Z' });

  it('reads the CalendarDay through the Church Timezone', () => {
    expect(today({ instant: lateEvening, timeZone: 'America/Sao_Paulo' })).toBe(
      '2027-01-04',
    );
    expect(today({ instant: lateEvening, timeZone: 'UTC' })).toBe('2027-01-05');
  });

  it('reads the TimeOfDay through the Church Timezone', () => {
    expect(
      toTimeOfDay({ instant: lateEvening, timeZone: 'America/Sao_Paulo' }),
    ).toBe('23:00');
  });

  it('reads the day after a DST transition correctly', () => {
    expect(
      today({
        instant: parseInstant({ value: '2027-11-07T04:30:00.000Z' }),
        timeZone: 'America/New_York',
      }),
    ).toBe('2027-11-07');
  });

  it('reads the CalendarDay through a fractional offset', () => {
    const at = (value: string) => parseInstant({ value });
    // Asia/Kolkata is +05:30; Asia/Kathmandu is +05:45.
    expect(
      today({ instant: at('2027-01-04T18:29:00Z'), timeZone: 'Asia/Kolkata' }),
    ).toBe('2027-01-04');
    expect(
      today({ instant: at('2027-01-04T18:30:00Z'), timeZone: 'Asia/Kolkata' }),
    ).toBe('2027-01-05');
    expect(
      today({
        instant: at('2027-01-04T18:14:00Z'),
        timeZone: 'Asia/Kathmandu',
      }),
    ).toBe('2027-01-04');
    expect(
      today({
        instant: at('2027-01-04T18:15:00Z'),
        timeZone: 'Asia/Kathmandu',
      }),
    ).toBe('2027-01-05');
  });

  it('reads the day after spring-forward on the new offset', () => {
    // 00:30 EDT on 2027-03-15; still EST it would be 23:30 on 2027-03-14.
    expect(
      today({
        instant: parseInstant({ value: '2027-03-15T04:30:00.000Z' }),
        timeZone: 'America/New_York',
      }),
    ).toBe('2027-03-15');
  });
});

describe('isDayBeforeToday', () => {
  // 02:00 UTC on Jan 5 is still Jan 4 in New York.
  const instant = parseInstant({ value: '2027-01-05T02:00:00.000Z' });
  const timeZone = 'America/New_York';
  const before = (value: string) =>
    isDayBeforeToday({
      day: parseCalendarDay({ value }),
      instant,
      timeZone,
    });

  it("is true only for days before the Church Timezone's today", () => {
    expect(before('2027-01-03')).toBe(true);
    expect(before('2027-01-04')).toBe(false);
    expect(before('2027-01-05')).toBe(false);
  });
});

describe('Church Timezone validation', () => {
  const day = parseCalendarDay({ value: '2027-01-04' });
  const time = parseTimeOfDay({ value: '10:00' });
  const instant = parseInstant({ value: '2027-01-04T10:00:00Z' });

  it.each([
    'UTC',
    'Etc/UTC',
    'America/Sao_Paulo',
    'Asia/Kolkata',
    'Asia/Kathmandu',
    'Pacific/Chatham',
  ])('accepts the IANA name %s', (timeZone) => {
    expect(isInstant({ value: toInstant({ day, time, timeZone }) })).toBe(true);
    expect(isCalendarDay({ value: today({ instant, timeZone }) })).toBe(true);
    expect(isTimeOfDay({ value: toTimeOfDay({ instant, timeZone }) })).toBe(
      true,
    );
  });

  it.each([
    '',
    ' ',
    '+05:30',
    '-03:00',
    '+0530',
    'Z',
    'UTC+3',
    'Nope/Zone',
    ' America/Sao_Paulo',
  ])('rejects %j in every function that takes a timeZone', (timeZone) => {
    const message = `Invalid TimeZone: "${timeZone}"`;
    expect(() => toInstant({ day, time, timeZone })).toThrow(
      InvalidTimeValueError,
    );
    expect(() => toInstant({ day, time, timeZone })).toThrow(message);
    expect(() => today({ instant, timeZone })).toThrow(message);
    expect(() => toTimeOfDay({ instant, timeZone })).toThrow(message);
  });
});

describe('persistence bridge', () => {
  it('round-trips an Instant through Date', () => {
    const value = parseInstant({ value: '2027-01-04T13:30:05.123Z' });
    const date = toDate({ instant: value });
    expect(date.getTime()).toBe(Date.parse('2027-01-04T13:30:05.123Z'));
    expect(fromDate({ date })).toBe(value);
  });

  it('rejects an invalid Date', () => {
    expect(() => fromDate({ date: new Date('nope') })).toThrow(
      InvalidTimeValueError,
    );
  });

  it('round-trips a CalendarDay through a date column at UTC midnight', () => {
    const day = parseCalendarDay({ value: '2027-01-04' });
    const date = toDateColumn({ day });
    expect(date.toISOString()).toBe('2027-01-04T00:00:00.000Z');
    expect(fromDateColumn({ date })).toBe(day);
  });

  it('reads a database time column into a TimeOfDay', () => {
    expect(fromTimeColumn({ value: '09:05:00' })).toBe('09:05');
  });

  it.each([
    '09:05',
    '09:05:30',
    '24:00:00',
    '9:05:00',
  ])('rejects time column value %s', (value) => {
    expect(() => fromTimeColumn({ value })).toThrow(InvalidTimeValueError);
  });
});

describe('calendarDayBounds', () => {
  interface BoundsCase {
    day: string;
    timeZone: string;
    start: string;
    end: string;
  }

  it.each<BoundsCase>([
    {
      day: '2027-01-04',
      timeZone: 'America/Sao_Paulo',
      start: '2027-01-04T03:00:00.000Z',
      end: '2027-01-05T03:00:00.000Z',
    },
    {
      day: '2027-01-04',
      timeZone: 'Asia/Kathmandu',
      start: '2027-01-03T18:15:00.000Z',
      end: '2027-01-04T18:15:00.000Z',
    },
    // Spring-forward: a 23-hour church day.
    {
      day: '2027-03-14',
      timeZone: 'America/New_York',
      start: '2027-03-14T05:00:00.000Z',
      end: '2027-03-15T04:00:00.000Z',
    },
    // Fall-back: a 25-hour church day.
    {
      day: '2027-11-07',
      timeZone: 'America/New_York',
      start: '2027-11-07T04:00:00.000Z',
      end: '2027-11-08T05:00:00.000Z',
    },
    // Midnight itself was skipped: the day starts at the first real Instant.
    {
      day: '2018-11-04',
      timeZone: 'America/Sao_Paulo',
      start: '2018-11-04T03:00:00.000Z',
      end: '2018-11-05T02:00:00.000Z',
    },
  ])('spans $day in $timeZone as [start, end)', ({
    day,
    timeZone,
    start,
    end,
  }) => {
    expect(
      calendarDayBounds({ day: parseCalendarDay({ value: day }), timeZone }),
    ).toEqual({ start, end });
  });
});

describe('Church Timezone spelling', () => {
  it.each([
    'utc',
    'america/sao_paulo',
  ])('rejects the wrongly cased name %s', (timeZone) => {
    expect(() =>
      today({
        instant: parseInstant({ value: '2027-01-04T12:00:00Z' }),
        timeZone,
      }),
    ).toThrow(new InvalidTimeValueError({ kind: 'TimeZone', value: timeZone }));
  });
});
