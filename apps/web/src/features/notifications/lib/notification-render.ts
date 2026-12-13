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
import { resolveNotificationLinks } from '@/features/notifications/lib/notification-navigation';
import type {
  AvailabilityBodyInput,
  CycleReadyToPrepareData,
  EventCancelledTitleInput,
  EventChangedData,
  EventMoveImpact,
  EventWhenInput,
  FormatShiftLineInput,
  MessageLine,
  MinistryAddedData,
  MinistryInvitationData,
  NotificationDetailLine,
  NotificationWords,
  RenderedNotification,
  ScheduleUpdateShift,
  WeekdayOfStartInput,
} from '@/features/notifications/lib/notification-render.types';
import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';
import {
  formatCalendarDateOnly,
  formatInstantOf,
} from '@/shared/utils/church-time';
import { pluralMessage } from '@/shared/utils/plural';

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

/** The four kinds that need the person, each with its fixed verb. */
function actionOf(kind: string): string | undefined {
  switch (kind) {
    case 'cycle_ready_to_prepare':
      return m.notification_action_prepare();
    case 'availability_opened':
    case 'availability_reminder':
      return m.notification_action_answer();
    case 'swap_request':
      return m.notification_action_resolve();
    case 'ministry_invitation':
      return m.notification_action_accept();
    default:
      return undefined;
  }
}

/**
 * Words for a Notification, rendered at read time from its kind and frozen
 * data, so the cached history follows a locale change. A kind this build does
 * not know yet (a later Flow, or a stale client) stays readable.
 */
export function renderNotification(
  item: GetNotifications200ItemsItem,
): RenderedNotification {
  const words = notificationWords(item);
  const action = actionOf(item.kind);
  return action ? { ...words, action } : words;
}

const plain = (text: string): NotificationDetailLine => ({ text });

function notificationWords(
  item: GetNotifications200ItemsItem,
): NotificationWords {
  switch (item.kind) {
    case 'ministry_invitation':
      return {
        ...ministryInvitationWords(item.data),
      };
    case 'availability_opened':
      return {
        title: m.notification_availability_opened_title(item.data),
        ...availabilityWords({ data: item.data, isReminder: false }),
      };
    case 'availability_reminder':
      return {
        title: m.notification_availability_reminder_title(item.data),
        ...availabilityWords({ data: item.data, isReminder: true }),
      };
    case 'schedule_updated': {
      const { data } = item;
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
          ministryName: data.ministryName,
        }),
        details,
      };
    }
    case 'schedule_published': {
      const { data } = item;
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
    }
    case 'swap_request': {
      const { data } = item;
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
    }
    case 'cycle_ready_to_prepare':
      return {
        ...cycleReadyToPrepareWords(item.data),
      };
    case 'event_cancelled': {
      const { data } = item;
      const locale = getLocale();
      return {
        title: eventCancelledTitle({ ...data, timeZone: data.churchTimezone }),
        summary: m.notification_event_cancelled_body(),
        details: data.shifts.map((shift) => ({
          change: 'removed' as const,
          text: formatShiftLine({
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
        })),
      };
    }
    case 'event_changed':
      return {
        ...eventChangedWords(item.data),
      };
    case 'swap_request_answered': {
      const { data } = item;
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
    }
    case 'swap_request_covered': {
      const { data } = item;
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
    }
    case 'swap_request_placed': {
      const { data } = item;
      return {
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
      };
    }
    case 'ministry_added': {
      const { data } = item;
      return {
        title: m.notification_ministry_added_title({
          ministryName: data.ministryName,
        }),
        summary: ministryAddedLine(data),
        details: resolveNotificationLinks(item).map(({ label }) =>
          plain(label),
        ),
      };
    }
    case 'ministry_removed': {
      const { data } = item;
      return {
        title: m.notification_ministry_removed_title({
          ministryName: data.ministryName,
        }),
        summary: m.notification_ministry_removed_body({
          actorName: data.actorName,
        }),
        details: [],
        ...(data.message
          ? {
              message: m.notification_ministry_removed_message({
                message: data.message,
              }),
            }
          : {}),
      };
    }
    case 'ministry_leader_level_changed': {
      const { data } = item;
      const names = { ministryName: data.ministryName };
      const leader = data.ministryAccessLevel === 'leader';
      return {
        title: leader
          ? m.notification_ministry_leader_level_leader_title(names)
          : m.notification_ministry_leader_level_volunteer_title(names),
        summary: leader
          ? m.notification_ministry_leader_level_leader_body()
          : m.notification_ministry_leader_level_volunteer_body(),
        details: [],
      };
    }
    default:
      return {
        title: m.notification_unknown_title(),
        summary: m.notification_unknown_body(),
        details: [],
        unknownKind: true,
      };
  }
}

/** Who added the person, as leader or with which Roles held now. */
function ministryAddedLine(data: MinistryAddedData): string {
  const { actorName, roleNames } = data;
  if (data.ministryAccessLevel === 'leader') {
    return m.notification_ministry_added_body_leader({ actorName });
  }
  if (roleNames.length === 0) {
    return m.notification_ministry_added_body_volunteer({ actorName });
  }
  return m.notification_ministry_added_body_roles({
    actorName,
    roleNames: new Intl.ListFormat(getLocale(), {
      type: 'conjunction',
    }).format(roleNames),
  });
}

/** The leader's optional message to a cover's people, as its own line. */
function messageOf(message: string | undefined): MessageLine {
  return message
    ? { message: m.notification_swap_request_message({ message }) }
    : {};
}

/**
 * T1's inviter-led offer from the frozen facts. A row stored before those
 * facts existed keeps its original words rather than guessing them.
 */
function ministryInvitationWords(
  data: MinistryInvitationData,
): NotificationWords {
  const { ministryName, churchName, churchTimezone, inviterName } = data;
  const { ministryAccessLevel, roleNames, expiresAt } = data;
  if (
    churchName === undefined ||
    churchTimezone === undefined ||
    inviterName === undefined ||
    ministryAccessLevel === undefined ||
    roleNames === undefined ||
    expiresAt === undefined
  ) {
    return {
      title: m.notification_ministry_invitation_title({ ministryName }),
      summary: m.notification_ministry_invitation_body({ ministryName }),
      details: [],
    };
  }
  const names = { inviterName, ministryName, churchName };
  const isLeader = ministryAccessLevel === 'leader';
  const expires = m.email_invitation_expires({
    expiresAt: formatInstantOf({ value: expiresAt, timeZone: churchTimezone }),
  });
  return {
    title: isLeader
      ? m.email_invitation_lead_title(names)
      : m.email_invitation_serve_title(names),
    summary: isLeader
      ? m.email_invitation_lead_body_inviter(names)
      : m.email_invitation_serve_body_inviter(names),
    details: [
      ...(roleNames.length > 0
        ? [plain(m.email_invitation_roles({ roles: roleNames.join(', ') }))]
        : []),
      plain(expires),
    ],
  };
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

/** N2: the sent Cycle, its days and Events, and the recipient's Ministries. */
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
