import { m } from '@church/i18n/messages';
import type { GreetingInput } from '@/features/core/home/lib/greeting.types';

/**
 * "Bom dia, André" by the hour in the Church's time zone: morning from 5:00,
 * afternoon from 12:00, evening from 18:00 (and through the night). Without a
 * name it greets alone.
 */
export function greeting({ hour, name }: GreetingInput): string {
  const firstName = name?.trim().split(/\s+/)[0];
  if (hour >= 5 && hour < 12)
    return firstName
      ? m.home_greeting_morning({ name: firstName })
      : m.home_greeting_morning_plain();
  if (hour >= 12 && hour < 18)
    return firstName
      ? m.home_greeting_afternoon({ name: firstName })
      : m.home_greeting_afternoon_plain();
  return firstName
    ? m.home_greeting_evening({ name: firstName })
    : m.home_greeting_evening_plain();
}
