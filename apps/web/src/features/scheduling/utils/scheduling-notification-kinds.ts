import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  formatDayLabel,
  formatTimeOfDay,
  parseInstant,
  today,
  toTimeOfDay,
} from '@lunalabs/time';
import type {
  FormatShiftLineInput,
  SchedulingNotificationKind,
} from '@/features/scheduling/utils/scheduling-notification-kinds.types';
import type {
  NotificationDetailLine,
  NotificationKinds,
} from '@/shared/components/notification-catalog.types';

function formatShiftLine({ shift, timeZone, locale }: FormatShiftLineInput) {
  const startsAt = parseInstant({ value: shift.startsAt });
  const endsAt = parseInstant({ value: shift.endsAt });
  const day = formatDayLabel({
    day: today({ instant: startsAt, timeZone }),
    locale,
  });
  const start = formatTimeOfDay({
    time: toTimeOfDay({ instant: startsAt, timeZone }),
  });
  const end = formatTimeOfDay({
    time: toTimeOfDay({ instant: endsAt, timeZone }),
  });
  return [
    day,
    `${start}–${end}`,
    shift.eventTitle,
    shift.roleName,
    shift.sectorName,
  ]
    .filter(Boolean)
    .join(' · ');
}

const plain = (text: string): NotificationDetailLine => ({ text });

/** Scheduling's notice kinds: their words, actions and where each opens. */
export const schedulingNotificationKinds: NotificationKinds<SchedulingNotificationKind> =
  {
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    schedule_published: {
      words({ data }) {
        const timeZone = data.churchTimezone;
        const shifts = data.shifts.map((shift) =>
          formatShiftLine({ shift, timeZone, locale: getLocale() }),
        );
        return {
          title: m.notification_schedule_published_title({
            ministryName: data.ministryName,
          }),
          summary: m.notification_schedule_published_body({
            cycleName: data.cycleName,
            ministryName: data.ministryName,
          }),
          details: shifts.map(plain),
        };
      },
      destination: () => ({ to: '/app/my-schedule' }),
    },
  };
