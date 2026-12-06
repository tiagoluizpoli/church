import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { addCalendarDays, formatDayLabel, now, today } from '@church/time';
import {
  type ChurchInstantInput,
  dayOf,
  formatTimeOf,
} from '@/shared/utils/church-time';

/** "10:42" today, "Ontem, 21:10" yesterday, else "ter 1 dez, 19:00", in the Church Timezone. */
export function notificationWhen(input: ChurchInstantInput): string {
  const time = formatTimeOf(input);
  const day = dayOf(input);
  const current = today({ instant: now(), timeZone: input.timeZone });
  if (day === current) return time;
  if (day === addCalendarDays({ day: current, days: -1 })) {
    return m.notification_when_yesterday({ time });
  }
  return `${formatDayLabel({ day, locale: getLocale() })}, ${time}`;
}
