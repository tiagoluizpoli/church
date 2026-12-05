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
} from '@church/time';
import { resolveNotificationLinks } from '@/features/notifications/lib/notification-navigation';
import type {
  AvailabilityBodyInput,
  CycleReadyToPrepareData,
  EventCancelledTitleInput,
  EventChangedData,
  EventMoveImpact,
  EventWhenInput,
  FormatShiftLineInput,
  MinistryAddedData,
  MinistryInvitationData,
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

/**
 * Words for a Notification, rendered at read time from its kind and frozen
 * data, so the cached history follows a locale change. A kind this build does
 * not know yet (a later Flow, or a stale client) stays readable.
 */
export function renderNotification(
  item: GetNotifications200ItemsItem,
): RenderedNotification {
  switch (item.kind) {
    case 'ministry_invitation':
      return {
        ...ministryInvitationWords(item.data),
        kindLabel: m.notification_kind_ministry_invitation(),
        actionLabel: m.notification_ministry_invitation_action(),
      };
    case 'availability_opened':
      return {
        title: m.notification_availability_opened_title(item.data),
        body: availabilityBody({ data: item.data, isReminder: false }),
        kindLabel: m.notification_kind_availability_opened(),
        actionLabel: m.email_availability_action(),
      };
    case 'availability_reminder':
      return {
        title: m.notification_availability_reminder_title(item.data),
        body: availabilityBody({ data: item.data, isReminder: true }),
        kindLabel: m.notification_kind_availability_reminder(),
        actionLabel: m.email_availability_action(),
      };
    case 'schedule_updated': {
      const { data } = item;
      const timeZone = data.churchTimezone;
      const format = (shift: ScheduleUpdateShift) =>
        formatShiftLine({ shift, timeZone, locale: getLocale() });
      const lines = data.changes.map((change) => {
        if (change.kind === 'moved') {
          return m.notification_schedule_updated_moved({
            before: format(change.before),
            after: format(change.after),
          });
        }
        const shift = format(change.assignment);
        return change.kind === 'added'
          ? m.notification_schedule_updated_added({ shift })
          : m.notification_schedule_updated_removed({ shift });
      });
      return {
        title: m.notification_schedule_updated_title({
          ministryName: data.ministryName,
        }),
        body: [
          m.notification_schedule_updated_body({
            cycleName: data.cycleName,
            ministryName: data.ministryName,
          }),
          ...lines,
        ].join('\n'),
        kindLabel: m.notification_kind_schedule_updated(),
        actionLabel: m.email_schedule_published_action(),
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
        body: [
          m.notification_schedule_published_body({
            cycleName: data.cycleName,
            ministryName: data.ministryName,
          }),
          ...shifts,
        ].join('\n'),
        kindLabel: m.notification_kind_schedule_published(),
        actionLabel: m.email_schedule_published_action(),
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
        body: [
          m.notification_swap_request_body({
            ministryName: data.ministryName,
            shift,
          }),
          ...(data.note
            ? [m.notification_swap_request_note({ note: data.note })]
            : []),
        ].join('\n'),
        kindLabel: m.notification_kind_swap_request(),
        actionLabel: m.notification_swap_request_action(),
      };
    }
    case 'cycle_ready_to_prepare':
      return {
        ...cycleReadyToPrepareWords(item.data),
        kindLabel: m.notification_kind_cycle_ready_to_prepare(),
        actionLabel: m.notification_cycle_ready_to_prepare_action(),
      };
    case 'event_cancelled': {
      const { data } = item;
      const locale = getLocale();
      return {
        title: eventCancelledTitle({ ...data, timeZone: data.churchTimezone }),
        body: [
          m.notification_event_cancelled_body(),
          ...data.shifts.map((shift) =>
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
          ),
        ].join('\n'),
        kindLabel: m.notification_kind_event_cancelled(),
        actionLabel: m.notification_event_cancelled_action(),
      };
    }
    case 'event_changed':
      return {
        ...eventChangedWords(item.data),
        kindLabel: m.notification_kind_event_changed(),
        actionLabel: m.notification_event_changed_action(),
      };
    case 'swap_request_answered': {
      const { data } = item;
      return {
        title: m.notification_swap_request_answered_title(),
        body: [
          m.notification_swap_request_answered_body({
            leaderName: data.leaderName,
          }),
          formatShiftLine({
            shift: data.shift,
            timeZone: data.churchTimezone,
            locale: getLocale(),
          }),
          ...(data.reply
            ? [
                m.notification_swap_request_answered_reply({
                  reply: data.reply,
                }),
              ]
            : []),
          m.notification_swap_request_answered_ask_again(),
        ].join('\n'),
        kindLabel: m.notification_kind_swap_request_answered(),
        actionLabel: m.notification_swap_request_answered_action(),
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
        body: [
          m.notification_swap_request_covered_body({
            leaderName: data.leaderName,
            shift,
          }),
          ...messageLine(data.message),
        ].join('\n'),
        kindLabel: m.notification_kind_swap_request_covered(),
        actionLabel: m.notification_swap_request_covered_action(),
      };
    }
    case 'swap_request_placed': {
      const { data } = item;
      return {
        title: m.notification_swap_request_placed_title({
          ministryName: data.ministryName,
        }),
        body: [
          formatShiftLine({
            shift: data.shift,
            timeZone: data.churchTimezone,
            locale: getLocale(),
          }),
          ...messageLine(data.message),
        ].join('\n'),
        kindLabel: m.notification_kind_swap_request_placed(),
        actionLabel: m.notification_swap_request_placed_action(),
      };
    }
    case 'ministry_added': {
      const { data } = item;
      return {
        title: m.notification_ministry_added_title({
          ministryName: data.ministryName,
        }),
        body: [
          ministryAddedLine(data),
          ...resolveNotificationLinks(item).map(({ label }) => label),
        ].join('\n'),
        kindLabel: m.notification_kind_ministry_added(),
        actionLabel: m.notification_ministry_added_action(),
      };
    }
    case 'ministry_removed': {
      const { data } = item;
      return {
        title: m.notification_ministry_removed_title({
          ministryName: data.ministryName,
        }),
        body: [
          m.notification_ministry_removed_body({ actorName: data.actorName }),
          ...(data.message
            ? [
                m.notification_ministry_removed_message({
                  message: data.message,
                }),
              ]
            : []),
        ].join('\n'),
        kindLabel: m.notification_kind_ministry_removed(),
        actionLabel: m.notification_ministry_removed_action(),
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
        body: leader
          ? m.notification_ministry_leader_level_leader_body()
          : m.notification_ministry_leader_level_volunteer_body(),
        kindLabel: m.notification_kind_ministry_leader_level_changed(),
        actionLabel: m.notification_ministry_leader_level_changed_action(),
      };
    }
    default:
      return {
        title: m.notification_unknown_title(),
        body: m.notification_unknown_body(),
        kindLabel: m.notification_unknown_kind(),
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
function messageLine(message: string | undefined): string[] {
  return message ? [m.notification_swap_request_message({ message })] : [];
}

/**
 * T1's inviter-led offer from the frozen facts. A row stored before those
 * facts existed keeps its original words rather than guessing them.
 */
function ministryInvitationWords(data: MinistryInvitationData) {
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
      body: m.notification_ministry_invitation_body({ ministryName }),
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
    body: [
      isLeader
        ? m.email_invitation_lead_body_inviter(names)
        : m.email_invitation_serve_body_inviter(names),
      ...(roleNames.length > 0
        ? [m.email_invitation_roles({ roles: roleNames.join(', ') })]
        : []),
      expires,
    ].join('\n'),
  };
}

/**
 * The email's fact lines; rows frozen before the count and Deadline lack them.
 * Only N4 says the Deadline was missed; N3 always says Answer by. Cycle bounds
 * and the Deadline name days, so no timezone applies.
 */
function availabilityBody({ data, isReminder }: AvailabilityBodyInput) {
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
  const markOnly = m.notification_availability_mark_only();
  if (answerBy === undefined) return `${shifts}\n${markOnly}`;
  const deadline = formatCalendarDateOnly({ value: answerBy });
  const answerLine =
    isReminder && deadlinePassed
      ? m.notification_availability_deadline_passed({ deadline })
      : m.notification_availability_answer_by({ deadline });
  return `${shifts}\n${answerLine}\n${markOnly}`;
}

/** N2: the sent Cycle, its days and Events, and the recipient's Ministries. */
function cycleReadyToPrepareWords(data: CycleReadyToPrepareData) {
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
    body: [
      m.notification_cycle_ready_to_prepare_body({
        cycleName,
        startDate: formatCalendarDateOnly({ value: data.cycleStartDate }),
        endDate: formatCalendarDateOnly({ value: data.cycleEndDate }),
        events,
      }),
      pluralMessage({
        count: ministries.length,
        one: () =>
          m.notification_cycle_ready_to_prepare_ministries_one(ministryList),
        other: () =>
          m.notification_cycle_ready_to_prepare_ministries_other(ministryList),
      }),
    ].join('\n'),
  };
}

/** N10: the Event, who changed it and the recipient's affected Ministries. */
function eventChangedWords(data: EventChangedData) {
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
      body: [
        when,
        ...change.impacts.map(({ ministryName, volunteerCount: count }) =>
          pluralMessage({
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
        ),
      ].join('\n'),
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
      body: [
        pluralMessage({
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
        ...change.impacts.map(eventMoveImpactLine),
      ].join('\n'),
    };
  }
  const ministryList = {
    ministryNames: ministries.map((ministry) => ministry.name).join(', '),
  };
  return {
    title: m.notification_event_changed_add_title({ cycleName, eventTitle }),
    body: [
      m.notification_event_changed_add_body({ adminName, when }),
      pluralMessage({
        count: ministries.length,
        one: () => m.notification_event_changed_ministries_one(ministryList),
        other: () =>
          m.notification_event_changed_ministries_other(ministryList),
      }),
    ].join('\n'),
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
