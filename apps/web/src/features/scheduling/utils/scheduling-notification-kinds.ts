import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  formatDayLabel,
  formatDayMonthShort,
  formatTimeOfDay,
  formatWeekdayInSentence,
  parseInstant,
  today,
  toTimeOfDay,
} from '@lunalabs/time';
import {
  ArrowLeftRight,
  CalendarCheck2,
  CalendarClock,
  CalendarX2,
} from 'lucide-react';
import type {
  AvailabilityBodyInput,
  CycleReadyToPrepareData,
  EventCancelledTitleInput,
  EventChangedData,
  EventMoveImpact,
  EventWhenInput,
  FormatShiftLineInput,
  MessageLine,
  ScheduleDestinationData,
  ScheduleUpdateShift,
  SchedulingNotificationCategory,
  SchedulingNotificationKind,
  WeekdayOfStartInput,
} from '@/features/scheduling/utils/scheduling-notification-kinds.types';
import type {
  NotificationCategoryDisplay,
  NotificationDetailLine,
  NotificationKinds,
  NotificationNavigationTarget,
  NotificationWords,
} from '@/shared/components/notification-catalog.types';
import { formatCalendarDateOnly } from '@/shared/utils/church-time';
import { pluralMessage } from '@/shared/utils/plural';

/** Scheduling's notice categories: label, icon and tone. */
export const schedulingNotificationCategories: Record<
  SchedulingNotificationCategory,
  NotificationCategoryDisplay
> = {
  schedules: {
    label: () => m.notification_category_schedules(),
    Icon: CalendarCheck2,
    tone: 'agenda',
  },
  availability: {
    label: () => m.notification_category_availability(),
    Icon: CalendarClock,
    tone: 'answer',
  },
  swaps: {
    label: () => m.notification_category_swaps(),
    Icon: ArrowLeftRight,
    tone: 'time',
  },
  events: {
    label: () => m.notification_category_events(),
    Icon: CalendarX2,
    tone: 'notice',
  },
};

const plain = (text: string): NotificationDetailLine => ({ text });

const MY_SCHEDULE: NotificationNavigationTarget = { to: '/app/my-schedule' };

/**
 * Scheduling's notice kinds: their words, rendered at read time from the
 * frozen data so the cached history follows a locale change, the fixed verb of
 * the four that need the person, and where each opens.
 */
export const schedulingNotificationKinds: NotificationKinds<SchedulingNotificationKind> =
  {
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    availability_opened: {
      words: ({ data }) => ({
        title: m.notification_availability_opened_title(data),
        ...availabilityWords({ data, isReminder: false }),
      }),
      action: () => m.notification_action_answer(),
      destination: ({ data: { checkId } }) => ({
        to: '/app/availability/$checkId',
        params: { checkId },
      }),
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    availability_reminder: {
      words: ({ data }) => ({
        title: m.notification_availability_reminder_title(data),
        ...availabilityWords({ data, isReminder: true }),
      }),
      action: () => m.notification_action_answer(),
      destination: ({ data: { checkId } }) => ({
        to: '/app/availability/$checkId',
        params: { checkId },
      }),
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    schedule_updated: {
      words({ data }) {
        const timeZone = data.churchTimezone;
        const format = (shift: ScheduleUpdateShift) =>
          formatShiftLine({ shift, timeZone, locale: getLocale() });
        const details = data.changes.map((change): NotificationDetailLine => {
          if (change.kind === 'moved') {
            return {
              change: 'changed',
              text: `${format(change.before)} → ${format(change.after)}`,
            };
          }
          return { change: change.kind, text: format(change.assignment) };
        });
        return {
          title: m.notification_schedule_updated_title({
            ministryName: data.ministryName,
          }),
          summary: m.notification_schedule_updated_body({
            cycleName: data.cycleName,
          }),
          details,
        };
      },
      destination: () => MY_SCHEDULE,
    },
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
          }),
          details: shifts.map(plain),
        };
      },
      destination: () => MY_SCHEDULE,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    swap_request: {
      words({ data }) {
        const shift = formatShiftLine({
          shift: data.shift,
          timeZone: data.churchTimezone,
          locale: getLocale(),
        });
        return {
          title: m.notification_swap_request_title(data),
          summary: m.notification_swap_request_body({
            ministryName: data.ministryName,
            shift,
          }),
          details: [],
          ...(data.note
            ? { message: m.notification_swap_request_note({ note: data.note }) }
            : {}),
        };
      },
      action: () => m.notification_action_resolve(),
      destination: ({ data: { ministryId, cycleId, swapRequestId } }) => ({
        to: '/app/schedules/$ministryId/$cycleId/assign',
        params: { ministryId, cycleId },
        // The same deep link the email carries.
        search: { swapRequest: swapRequestId },
      }),
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    cycle_ready_to_prepare: {
      words: ({ data }) => cycleReadyToPrepareWords(data),
      action: () => m.notification_action_prepare(),
      destination: ({ data }) => scheduleDestination(data),
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    event_cancelled: {
      words({ data }) {
        const locale = getLocale();
        const lines = data.shifts.map((shift) =>
          formatShiftLine({
            // Hidden: the Volunteer's own Ministry and Role, nothing of the Event.
            shift: data.hidden
              ? {
                  ...shift,
                  eventTitle: shift.ministryName,
                  sectorName: undefined,
                }
              : shift,
            timeZone: data.churchTimezone,
            locale,
          }),
        );
        return {
          title: eventCancelledTitle({
            ...data,
            timeZone: data.churchTimezone,
          }),
          // The body ends on a colon: the Shifts finish its sentence.
          summary: `${m.notification_event_cancelled_body()} ${lines.join('; ')}`,
          details:
            lines.length > 1
              ? lines.map((text) => ({ change: 'removed' as const, text }))
              : [],
        };
      },
      destination: () => MY_SCHEDULE,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    event_changed: {
      words: ({ data }) => eventChangedWords(data),
      destination: ({ data }) => scheduleDestination(data),
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    swap_request_answered: {
      words({ data }) {
        const shift = formatShiftLine({
          shift: data.shift,
          timeZone: data.churchTimezone,
          locale: getLocale(),
        });
        const kept = m.notification_swap_request_answered_body({
          leaderName: data.leaderName,
        });
        return {
          title: m.notification_swap_request_answered_title(),
          summary: `${kept} ${shift}`,
          details: [plain(m.notification_swap_request_answered_ask_again())],
          ...(data.reply
            ? {
                message: m.notification_swap_request_answered_reply({
                  reply: data.reply,
                }),
              }
            : {}),
        };
      },
      destination: ({ data: { assignmentId } }) => ({
        to: '/app/my-schedule/$assignmentId',
        params: { assignmentId },
      }),
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    swap_request_covered: {
      words({ data }) {
        const shift = formatShiftLine({
          shift: data.shift,
          timeZone: data.churchTimezone,
          locale: getLocale(),
        });
        return {
          title: m.notification_swap_request_covered_title(),
          summary: m.notification_swap_request_covered_body({
            leaderName: data.leaderName,
            shift,
          }),
          details: [],
          ...messageOf(data.message),
        };
      },
      destination: () => MY_SCHEDULE,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    swap_request_placed: {
      words: ({ data }) => ({
        title: m.notification_swap_request_placed_title({
          ministryName: data.ministryName,
        }),
        summary: formatShiftLine({
          shift: data.shift,
          timeZone: data.churchTimezone,
          locale: getLocale(),
        }),
        details: [],
        ...messageOf(data.message),
      }),
      destination: ({ data: { assignmentId } }) => ({
        to: '/app/my-schedule/$assignmentId',
        params: { assignmentId },
      }),
    },
  };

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

/** One Ministry opens its Schedule; several open the Cycle-keeping picker. */
function scheduleDestination({
  cycleId,
  ministries,
}: ScheduleDestinationData): NotificationNavigationTarget {
  const [only, ...others] = ministries;
  return only && others.length === 0
    ? {
        to: '/app/schedules/$ministryId/$cycleId',
        params: { ministryId: only.id, cycleId },
      }
    : {
        to: '/app/schedules',
        search: {
          cycleId,
          ministryIds: ministries.map(({ id }) => id).join(','),
        },
      };
}

/** The leader's optional message to a cover's people, as its own line. */
function messageOf(message: string | undefined): MessageLine {
  return message
    ? { message: m.notification_swap_request_message({ message }) }
    : {};
}

/**
 * The email's fact lines; rows frozen before the count and Deadline lack them.
 * Only N4 says the Deadline was missed; N3 always says Answer by. Cycle bounds
 * and the Deadline name days, so no timezone applies.
 */
function availabilityWords({ data, isReminder }: AvailabilityBodyInput) {
  const { shiftCount, answerBy, deadlinePassed } = data;
  const days = {
    startDate: formatCalendarDateOnly({ value: data.cycleStartDate }),
    endDate: formatCalendarDateOnly({ value: data.cycleEndDate }),
  };
  const body = (shifts: string) =>
    isReminder
      ? m.notification_availability_reminder_body({ shifts, ...days })
      : m.notification_availability_opened_body({ shifts, ...days });
  const shifts =
    shiftCount === undefined
      ? m.notification_availability_span(days)
      : body(
          pluralMessage({
            count: shiftCount,
            one: () => m.notification_availability_shifts_one(),
            other: () =>
              m.notification_availability_shifts_other({ count: shiftCount }),
          }),
        );
  const markOnly = plain(m.notification_availability_mark_only());
  if (answerBy === undefined) return { summary: shifts, details: [markOnly] };
  const deadline = formatCalendarDateOnly({ value: answerBy });
  const answerLine =
    isReminder && deadlinePassed
      ? m.notification_availability_deadline_passed({ deadline })
      : m.notification_availability_answer_by({ deadline });
  return { summary: shifts, details: [plain(answerLine), markOnly] };
}

/** N2: the open Cycle, its days and Events, and the recipient's Ministries. */
function cycleReadyToPrepareWords(
  data: CycleReadyToPrepareData,
): NotificationWords {
  const { cycleName, eventCount, ministries } = data;
  const events = pluralMessage({
    count: eventCount,
    one: m.notification_cycle_ready_to_prepare_events_one,
    other: () =>
      m.notification_cycle_ready_to_prepare_events_other({ count: eventCount }),
  });
  const ministryList = {
    ministryNames: ministries.map((ministry) => ministry.name).join(', '),
  };
  return {
    title: m.notification_cycle_ready_to_prepare_title({ cycleName }),
    summary: m.notification_cycle_ready_to_prepare_body({
      cycleName,
      startDate: formatCalendarDateOnly({ value: data.cycleStartDate }),
      endDate: formatCalendarDateOnly({ value: data.cycleEndDate }),
      events,
    }),
    details: [
      plain(
        pluralMessage({
          count: ministries.length,
          one: () =>
            m.notification_cycle_ready_to_prepare_ministries_one(ministryList),
          other: () =>
            m.notification_cycle_ready_to_prepare_ministries_other(
              ministryList,
            ),
        }),
      ),
    ],
  };
}

/** N10: the Event, who changed it and the recipient's affected Ministries. */
function eventChangedWords(data: EventChangedData): NotificationWords {
  const { cycleName, ministries, change, churchTimezone } = data;
  const { adminName, hidden, eventTimeBlockId } = data;
  const eventTitle = hidden
    ? hiddenEventName({ start: change.start, timeZone: churchTimezone })
    : data.eventTitle;
  const when = eventWhen({ ...change, timeZone: churchTimezone });
  if (change.kind === 'cancel') {
    return {
      title: eventCancelledTitle({
        eventTitle,
        hidden,
        eventTimeBlockId,
        start: change.start,
        timeZone: churchTimezone,
      }),
      summary: when,
      details: change.impacts.map(
        ({ ministryName, volunteerCount: count }) => ({
          change: 'removed' as const,
          text: pluralMessage({
            count,
            one: () =>
              m.notification_event_changed_cancel_ministry_one({
                ministryName,
                adminName,
              }),
            other: () =>
              m.notification_event_changed_cancel_ministry_other({
                ministryName,
                adminName,
                count,
              }),
          }),
        }),
      ),
    };
  }
  if (change.kind === 'move') {
    const previous = eventWhen({
      start: change.previousStart,
      end: change.previousEnd,
      timeZone: churchTimezone,
    });
    const { volunteerCount: count } = change;
    return {
      title: m.notification_event_changed_move_title({ eventTitle, when }),
      summary: pluralMessage({
        count,
        one: () =>
          m.notification_event_changed_move_body_one({ adminName, previous }),
        other: () =>
          m.notification_event_changed_move_body_other({
            adminName,
            previous,
            count,
          }),
      }),
      details: change.impacts.map((impact) => ({
        change: 'changed' as const,
        text: eventMoveImpactLine(impact),
      })),
    };
  }
  const ministryList = {
    ministryNames: ministries.map((ministry) => ministry.name).join(', '),
  };
  return {
    title: m.notification_event_changed_add_title({ cycleName, eventTitle }),
    summary: m.notification_event_changed_add_body({ adminName, when }),
    details: [
      {
        change: 'added',
        text: pluralMessage({
          count: ministries.length,
          one: () => m.notification_event_changed_ministries_one(ministryList),
          other: () =>
            m.notification_event_changed_ministries_other(ministryList),
        }),
      },
    ],
  };
}

/** One Ministry's affected count, noting answers given for the old time. */
function eventMoveImpactLine({
  ministryName,
  volunteerCount: count,
  answersGiven,
}: EventMoveImpact): string {
  const line = pluralMessage({
    count,
    one: () => m.notification_event_changed_move_ministry_one({ ministryName }),
    other: () =>
      m.notification_event_changed_move_ministry_other({ ministryName, count }),
  });
  return answersGiven ? `${line} · ${m.prepare_answers_coverage_note()}` : line;
}

/** The start's Church-Timezone weekday as it reads mid-sentence. */
function weekdayOfStart({ start, timeZone }: WeekdayOfStartInput): string {
  const startInstant = parseInstant({ value: start });
  const startDay = today({ instant: startInstant, timeZone });
  const locale = getLocale();
  return formatWeekdayInSentence({ day: startDay, locale });
}

/** What stands in for a hidden Event's title: `Friday event`. */
function hiddenEventName(input: WeekdayOfStartInput): string {
  const weekday = weekdayOfStart(input);
  return m.notification_hidden_event_name({ weekday });
}

/**
 * N9 and N10 cancel share it: the scope's Church-Timezone day. Hidden names the
 * weekday and start time instead of the title.
 */
function eventCancelledTitle({
  eventTitle,
  hidden,
  eventTimeBlockId,
  start,
  timeZone,
}: EventCancelledTitleInput): string {
  const startInstant = parseInstant({ value: start });
  const startDay = today({ instant: startInstant, timeZone });
  const locale = getLocale();
  if (hidden) {
    const weekday = weekdayOfStart({ start, timeZone });
    const startTime = toTimeOfDay({ instant: startInstant, timeZone });
    const time = formatTimeOfDay({ time: startTime });
    if (eventTimeBlockId) {
      return m.notification_hidden_time_block_cancelled_title({
        weekday,
        time,
      });
    }
    const date = formatDayMonthShort({ day: startDay, locale });
    return m.notification_hidden_event_cancelled_title({ weekday, date, time });
  }
  const day = formatDayLabel({ day: startDay, locale });
  return m.notification_event_cancelled_title({ eventTitle, day });
}

/** The Church-Timezone day and time range of an Event. */
function eventWhen({ start, end, timeZone }: EventWhenInput): string {
  const startInstant = parseInstant({ value: start });
  const endInstant = parseInstant({ value: end });
  const startDay = today({ instant: startInstant, timeZone });
  const startTime = toTimeOfDay({ instant: startInstant, timeZone });
  const endTime = toTimeOfDay({ instant: endInstant, timeZone });
  const locale = getLocale();
  const day = formatDayLabel({ day: startDay, locale });
  const from = formatTimeOfDay({ time: startTime });
  const to = formatTimeOfDay({ time: endTime });
  return `${day} · ${from}–${to}`;
}
