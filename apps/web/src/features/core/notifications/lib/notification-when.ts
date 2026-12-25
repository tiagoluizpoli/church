import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  addCalendarDays,
  type CalendarDay,
  formatDayHeading,
  now,
  today,
} from '@lunalabs/time';
import { dayOf, formatTimeOf } from '@/shared/utils/church-time';
import type { ChurchInstantInput } from '@/shared/utils/church-time.types';

interface NotificationDayHeadingInput {
  day: CalendarDay;
  timeZone: string;
}

/** "10:42" today, "Ontem, 21:10" yesterday, else "Terça, 1 de dez., 19:00", in the Church Timezone. */
export function notificationWhen(input: ChurchInstantInput): string {
  const time = formatTimeOf(input);
  const day = dayOf(input);
  const current = today({ instant: now(), timeZone: input.timeZone });
  if (day === current) return time;
  if (day === addCalendarDays({ day: current, days: -1 })) {
    return m.notification_when_yesterday({ time });
  }
  return `${formatDayHeading({ day, locale: getLocale() })}, ${time}`;
}

/** A day row on the Notifications page: "Hoje", "Ontem", else "Terça, 1 de dez.". */
export function notificationDayHeading({
  day,
  timeZone,
}: NotificationDayHeadingInput): string {
  const current = today({ instant: now(), timeZone });
  if (day === current) return m.notification_day_today();
  if (day === addCalendarDays({ day: current, days: -1 })) {
    return m.notification_day_yesterday();
  }
  return formatDayHeading({ day, locale: getLocale() });
}
