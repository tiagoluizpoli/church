import { m } from '@church/i18n/messages';
import { describe, expect, it } from 'vitest';
import { greeting } from '@/features/core/home/lib/greeting';

describe('greeting', () => {
  it('greets by the hour with the first name', () => {
    expect(greeting({ hour: 5, name: 'André Carvalho' })).toBe(
      m.home_greeting_morning({ name: 'André' }),
    );
    expect(greeting({ hour: 11, name: 'André' })).toBe(
      m.home_greeting_morning({ name: 'André' }),
    );
    expect(greeting({ hour: 12, name: 'André' })).toBe(
      m.home_greeting_afternoon({ name: 'André' }),
    );
    expect(greeting({ hour: 17, name: 'André' })).toBe(
      m.home_greeting_afternoon({ name: 'André' }),
    );
    expect(greeting({ hour: 18, name: 'André' })).toBe(
      m.home_greeting_evening({ name: 'André' }),
    );
    // Past midnight is still night until 5:00.
    expect(greeting({ hour: 4, name: 'André' })).toBe(
      m.home_greeting_evening({ name: 'André' }),
    );
  });

  it('greets alone without a name', () => {
    expect(greeting({ hour: 9, name: null })).toBe(
      m.home_greeting_morning_plain(),
    );
    expect(greeting({ hour: 14, name: '  ' })).toBe(
      m.home_greeting_afternoon_plain(),
    );
  });
});
