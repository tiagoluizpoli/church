import { parseCalendarDay, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { earliestTurnOffOf } from '@/modules/billing/domain/services/trial/earliest-turn-off';

const SAO_PAULO = 'America/Sao_Paulo';
/** Free to 30/11, costing money from 01/12. */
const CHARGEABLE_FROM = parseCalendarDay({ value: '2026-12-01' });

const earliestAt = (at: string, timeZone = SAO_PAULO) =>
  earliestTurnOffOf({
    chargeableFrom: CHARGEABLE_FROM,
    at: parseInstant({ value: at }),
    timeZone,
  });

describe('the earliest a turn-off asked for at an instant applies', () => {
  it.each([
    ['in the middle of the Trial', '2026-11-15T15:00:00.000Z'],
    // 23:00 on 30/11 in São Paulo is already 01/12 in UTC.
    ['late on the Trial’s last day', '2026-12-01T02:00:00.000Z'],
  ])('is at once %s', (_case, at) => {
    expect(earliestAt(at)).toBe(at);
  });

  it.each([
    // 00:00 on 01/12, its first day costing money, in São Paulo.
    [
      'on the first day it costs money',
      '2026-12-01T03:00:00.000Z',
      '2027-01-01T03:00:00.000Z',
    ],
    // 31 days in December: the 31st still waits for the 1st.
    [
      'on the last day of a 31-day month',
      '2026-12-31T23:59:00.000Z',
      '2027-01-01T03:00:00.000Z',
    ],
    // 00:30 on 01/01 in São Paulo: January is the month it pays for now.
    [
      'just after a month began',
      '2027-01-01T03:30:00.000Z',
      '2027-02-01T03:00:00.000Z',
    ],
    // 30 days in April: its 30th waits for 01/05, not 02/05.
    [
      'on the last day of a 30-day month',
      '2027-04-30T12:00:00.000Z',
      '2027-05-01T03:00:00.000Z',
    ],
    // 23:30 on 30/04 in São Paulo is already 01/05 in UTC.
    [
      'late on a 30-day month’s last day',
      '2027-05-01T02:30:00.000Z',
      '2027-05-01T03:00:00.000Z',
    ],
    [
      'in the middle of a 30-day month',
      '2027-06-15T12:00:00.000Z',
      '2027-07-01T03:00:00.000Z',
    ],
    ['in February', '2027-02-10T12:00:00.000Z', '2027-03-01T03:00:00.000Z'],
  ])('is 00:00 on the 1st of next month in the Church’s time zone %s', (_case, at, earliest) => {
    expect(earliestAt(at)).toBe(earliest);
  });

  it('follows the Church’s own time zone, not São Paulo’s', () => {
    // 23:00 on 31/12 in São Paulo is already 01/01 in Tokyo.
    expect(earliestAt('2027-01-01T02:00:00.000Z', 'Asia/Tokyo')).toBe(
      '2027-01-31T15:00:00.000Z',
    );
  });
});
