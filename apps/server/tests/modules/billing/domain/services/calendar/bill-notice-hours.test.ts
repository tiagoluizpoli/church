import { parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { isBillNoticeTime } from '@/modules/billing/domain/services/calendar/bill-notice-hours';

const answerAt = (value: string, timeZone: string) =>
  isBillNoticeTime({ instant: parseInstant({ value }), timeZone });

describe('the hours a bill notice may leave in', () => {
  it('start at 08:00 of the Church’s day and last to its end', () => {
    // São Paulo is UTC-3.
    expect(answerAt('2027-04-01T03:00:00Z', 'America/Sao_Paulo')).toBe(false);
    expect(answerAt('2027-04-01T10:59:59Z', 'America/Sao_Paulo')).toBe(false);
    expect(answerAt('2027-04-01T11:00:00Z', 'America/Sao_Paulo')).toBe(true);
    expect(answerAt('2027-04-02T02:59:59Z', 'America/Sao_Paulo')).toBe(true);
  });

  it('follow each Church’s own time zone at one instant', () => {
    const instant = '2027-04-01T11:30:00Z';
    expect(answerAt(instant, 'America/Sao_Paulo')).toBe(true);
    expect(answerAt(instant, 'America/Manaus')).toBe(false);
    expect(answerAt(instant, 'Europe/Lisbon')).toBe(true);
  });
});
