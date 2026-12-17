import { overwriteGetLocale } from '@church/i18n/runtime';
import { parseCalendarDay, parseInstant, setTestClock } from '@lunalabs/time';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  notificationDayHeading,
  notificationWhen,
} from '@/features/core/notifications/lib/notification-when';

const timeZone = 'America/Sao_Paulo';

beforeEach(() => {
  // 13:10Z on Thursday 3 Dec is 10:10 in São Paulo.
  setTestClock({
    instant: parseInstant({ value: '2026-12-03T13:10:00.000Z' }),
  });
  overwriteGetLocale(() => 'pt-BR');
});

afterEach(() => overwriteGetLocale(() => 'pt-BR'));

describe('notificationDayHeading', () => {
  it('names today, yesterday, then the day, in the Church Timezone', () => {
    const heading = (value: string) =>
      notificationDayHeading({ day: parseCalendarDay({ value }), timeZone });

    expect(heading('2026-12-03')).toBe('Hoje');
    expect(heading('2026-12-02')).toBe('Ontem');
    expect(heading('2026-12-01')).toBe('Terça, 1 de dez.');
  });
});

describe('notificationWhen', () => {
  it('says the time today and "Ontem, {hora}" yesterday', () => {
    expect(
      notificationWhen({ value: '2026-12-03T12:42:00.000Z', timeZone }),
    ).toBe('09:42');
    // 00:10Z on the 3rd is still the 2nd, 21:10, in São Paulo.
    expect(
      notificationWhen({ value: '2026-12-03T00:10:00.000Z', timeZone }),
    ).toBe('Ontem, 21:10');
  });

  it('names an older day as the Notifications page does, then the time', () => {
    expect(
      notificationWhen({ value: '2026-12-01T22:00:00.000Z', timeZone }),
    ).toBe('Terça, 1 de dez., 19:00');
  });
});
