import { m } from '@church/i18n/messages';
import {
  formatCalendarDay,
  formatDayLabel,
  formatDayMonthShort,
  formatTimeOfDay,
  formatWeekdayInSentence,
  today,
  toTimeOfDay,
} from '@lunalabs/time';
import type {
  SchedulePublishedEmail,
  SchedulingEmailPayload,
} from '../../domain/contracts/infrastructure/scheduling-email-sender';
import type {
  AvailabilityFactLinesInput,
  CycleReadyToPrepareContentInput,
  EventCancelledContentInput,
  EventCancelledTitleInput,
  EventChangedContentInput,
  EventMoveImpactLineInput,
  MemberNotificationContentInput,
  SwapRequestAnsweredContentInput,
  SwapRequestCoveredContentInput,
  SwapRequestPlacedContentInput,
} from '../../domain/contracts/infrastructure/scheduling-email-templates';
import type { EmailContent } from '@/modules/core/domain/contracts/infrastructure/email-layout';
import type { EmailTemplates } from '@/modules/core/domain/contracts/infrastructure/email-templates';
import {
  formatEventWhen,
  formatShiftLine,
} from '@/modules/core/infrastructure/services/email-shift-line';

/** Scheduling's wording, one template per kind it sends. */
export const schedulingEmailTemplates: EmailTemplates<SchedulingEmailPayload> =
  {
    'availability.opened': { content: memberNotificationContent },
    'availability.reminder': { content: memberNotificationContent },
    'schedule.published': { content: memberNotificationContent },
    'schedule.updated': { content: memberNotificationContent },
    'swap.request': { content: memberNotificationContent },
    'cycle.ready-to-prepare': { content: cycleReadyToPrepareContent },
    'event.changed': { content: eventChangedContent },
    'event.cancelled': { content: eventCancelledContent },
    'swap-request.answered': { content: swapRequestAnsweredContent },
    'swap-request.covered': { content: swapRequestCoveredContent },
    'swap-request.placed': { content: swapRequestPlacedContent },
  };

/** Title and body reuse the bell's catalog keys, so both channels agree. */
function memberNotificationContent({
  payload,
  locale,
}: MemberNotificationContentInput): EmailContent {
  const options = { locale };
  const { churchName, ministryName } = payload;
  const firstName = payload.recipientFirstName.trim();
  const base = {
    greeting: firstName
      ? m.email_greeting_notification({ firstName }, options)
      : m.email_greeting_transactional({}, options),
    footer: m.email_footer_membership({ churchName }, options),
  };
  if (payload.kind === 'swap.request') {
    const title = m.notification_swap_request_title(
      { volunteerName: payload.volunteerName },
      options,
    );
    const shift = formatShiftLine({
      ...payload.shift,
      churchTimezone: payload.churchTimezone,
      locale,
    });
    return {
      ...base,
      subject: title,
      heading: title,
      facts: payload.note
        ? [
            m.notification_swap_request_body({ ministryName, shift }, options),
            m.notification_swap_request_note({ note: payload.note }, options),
          ]
        : [m.notification_swap_request_body({ ministryName, shift }, options)],
      action: {
        label: m.notification_swap_request_action({}, options),
        url: payload.actionUrl,
      },
    };
  }
  if (payload.kind === 'schedule.updated') {
    const title = m.notification_schedule_updated_title(
      { ministryName },
      options,
    );
    const format = (shift: SchedulePublishedEmail['shifts'][number]) =>
      formatShiftLine({
        ...shift,
        churchTimezone: payload.churchTimezone,
        locale,
      });
    const list = payload.changes.map((change) => {
      if (change.kind === 'moved') {
        return m.notification_schedule_updated_moved(
          { before: format(change.before), after: format(change.after) },
          options,
        );
      }
      const shift = format(change.assignment);
      return change.kind === 'added'
        ? m.notification_schedule_updated_added({ shift }, options)
        : m.notification_schedule_updated_removed({ shift }, options);
    });
    return {
      ...base,
      subject: title,
      heading: title,
      facts: [
        m.notification_schedule_updated_body(
          { cycleName: payload.cycleName, ministryName },
          options,
        ),
      ],
      list,
      action: {
        label: m.email_schedule_published_action({}, options),
        url: payload.actionUrl,
      },
    };
  }
  if (payload.kind === 'schedule.published') {
    const title = m.notification_schedule_published_title(
      { ministryName },
      options,
    );
    const body = m.notification_schedule_published_body(
      { cycleName: payload.cycleName, ministryName },
      options,
    );
    return {
      ...base,
      subject: title,
      heading: title,
      facts: [body, m.email_schedule_published_shifts({}, options)],
      list: payload.shifts.map((shift) =>
        formatShiftLine({
          ...shift,
          churchTimezone: payload.churchTimezone,
          locale,
        }),
      ),
      action: {
        label: m.email_schedule_published_action({}, options),
        url: payload.actionUrl,
      },
    };
  }
  const { cycleName } = payload;
  const title =
    payload.kind === 'availability.reminder'
      ? m.notification_availability_reminder_title(
          { ministryName, cycleName },
          options,
        )
      : m.notification_availability_opened_title(
          { ministryName, cycleName },
          options,
        );
  return {
    ...base,
    subject: title,
    heading: title,
    facts: availabilityFactLines({ payload, locale }),
    action: {
      label: m.email_availability_action({}, options),
      url: payload.actionUrl,
    },
  };
}

/**
 * The Shift count and span, the Deadline when set, then what to do. Only N4
 * says the Deadline was missed; N3 is a first ask, so it always says Answer by.
 */
function availabilityFactLines({
  payload,
  locale,
}: AvailabilityFactLinesInput): EmailContent['facts'] {
  const options = { locale };
  const { shiftCount, answerBy, deadlinePassed } = payload;
  const isReminder = payload.kind === 'availability.reminder';
  const days = {
    startDate: formatCalendarDay({ day: payload.cycleStartDate }),
    endDate: formatCalendarDay({ day: payload.cycleEndDate }),
  };
  const body = (shifts: string) =>
    isReminder
      ? m.notification_availability_reminder_body({ shifts, ...days }, options)
      : m.notification_availability_opened_body({ shifts, ...days }, options);
  const shifts =
    shiftCount === undefined
      ? m.notification_availability_span(days, options)
      : body(
          shiftCount === 1
            ? m.notification_availability_shifts_one({}, options)
            : m.notification_availability_shifts_other(
                { count: shiftCount },
                options,
              ),
        );
  const markOnly = m.notification_availability_mark_only({}, options);
  if (answerBy === undefined) return [shifts, markOnly];
  const deadline = formatCalendarDay({ day: answerBy });
  return [
    shifts,
    isReminder && deadlinePassed
      ? m.notification_availability_deadline_passed({ deadline }, options)
      : m.notification_availability_answer_by({ deadline }, options),
    markOnly,
  ];
}

/** N2 on the bell's catalog keys: Cycle, its dates and Events, the Ministries. */
function cycleReadyToPrepareContent({
  payload,
  locale,
}: CycleReadyToPrepareContentInput): EmailContent {
  const options = { locale };
  const { churchName, cycleName, eventCount, ministryNames } = payload;
  const firstName = payload.recipientFirstName.trim();
  const title = m.notification_cycle_ready_to_prepare_title(
    { cycleName },
    options,
  );
  const events =
    eventCount === 1
      ? m.notification_cycle_ready_to_prepare_events_one({}, options)
      : m.notification_cycle_ready_to_prepare_events_other(
          { count: eventCount },
          options,
        );
  const ministryList = { ministryNames: ministryNames.join(', ') };
  return {
    subject: title,
    greeting: firstName
      ? m.email_greeting_notification({ firstName }, options)
      : m.email_greeting_transactional({}, options),
    heading: title,
    facts: [
      m.notification_cycle_ready_to_prepare_body(
        {
          cycleName,
          startDate: formatCalendarDay({ day: payload.cycleStartDate }),
          endDate: formatCalendarDay({ day: payload.cycleEndDate }),
          events,
        },
        options,
      ),
      ministryNames.length === 1
        ? m.notification_cycle_ready_to_prepare_ministries_one(
            ministryList,
            options,
          )
        : m.notification_cycle_ready_to_prepare_ministries_other(
            ministryList,
            options,
          ),
    ],
    action: {
      label: m.notification_cycle_ready_to_prepare_action({}, options),
      url: payload.actionUrl,
    },
    footer: m.email_footer_membership({ churchName }, options),
  };
}

/** N10 on the bell's catalog keys; `change.kind` picks the wording. */
function eventChangedContent({
  payload,
  locale,
}: EventChangedContentInput): EmailContent {
  const options = { locale };
  const { change, cycleName, eventTitle, ministryNames, churchName } = payload;
  const { adminName, churchTimezone, hidden, eventTimeBlockId } = payload;
  const firstName = payload.recipientFirstName.trim();
  const when = formatEventWhen({
    start: change.start,
    end: change.end,
    churchTimezone,
    locale,
  });
  const ministryList = { ministryNames: ministryNames.join(', ') };
  let title: string;
  let facts: EmailContent['facts'];
  let list: string[] = [];
  if (change.kind === 'cancel') {
    title = eventCancelledTitle({
      eventTitle,
      hidden,
      eventTimeBlockId,
      start: change.start,
      churchTimezone,
      locale,
    });
    facts = [when];
    list = change.impacts.map(({ ministryName, volunteerCount: count }) =>
      count === 1
        ? m.notification_event_changed_cancel_ministry_one(
            { ministryName, adminName },
            options,
          )
        : m.notification_event_changed_cancel_ministry_other(
            { ministryName, adminName, count },
            options,
          ),
    );
  } else if (change.kind === 'move') {
    const previous = formatEventWhen({
      start: change.previousStart,
      end: change.previousEnd,
      churchTimezone,
      locale,
    });
    const { volunteerCount: count } = change;
    title = m.notification_event_changed_move_title(
      { eventTitle, when },
      options,
    );
    facts = [
      count === 1
        ? m.notification_event_changed_move_body_one(
            { adminName, previous },
            options,
          )
        : m.notification_event_changed_move_body_other(
            { adminName, previous, count },
            options,
          ),
    ];
    list = change.impacts.map((impact) =>
      eventMoveImpactLine({ impact, locale }),
    );
  } else {
    title = m.notification_event_changed_add_title(
      { cycleName, eventTitle },
      options,
    );
    facts = [
      m.notification_event_changed_add_body({ adminName, when }, options),
      ministryNames.length === 1
        ? m.notification_event_changed_ministries_one(ministryList, options)
        : m.notification_event_changed_ministries_other(ministryList, options),
    ];
  }
  return {
    subject: title,
    greeting: firstName
      ? m.email_greeting_notification({ firstName }, options)
      : m.email_greeting_transactional({}, options),
    heading: title,
    facts,
    list,
    action: {
      label: m.notification_event_changed_action({}, options),
      url: payload.actionUrl,
    },
    footer: m.email_footer_membership({ churchName }, options),
  };
}

/** One Ministry's affected count, noting answers given for the old time. */
function eventMoveImpactLine({
  impact: { ministryName, volunteerCount: count, answersGiven },
  locale,
}: EventMoveImpactLineInput): string {
  const options = { locale };
  const line =
    count === 1
      ? m.notification_event_changed_move_ministry_one(
          { ministryName },
          options,
        )
      : m.notification_event_changed_move_ministry_other(
          { ministryName, count },
          options,
        );
  return answersGiven
    ? `${line} · ${m.prepare_answers_coverage_note({}, options)}`
    : line;
}

/**
 * N9 and N10 cancel share it: `Cancelado: {event} · {day}`, the scope's
 * Church-Timezone day. Hidden names the weekday and start time instead.
 */
function eventCancelledTitle({
  eventTitle,
  hidden,
  eventTimeBlockId,
  start,
  churchTimezone: timeZone,
  locale,
}: EventCancelledTitleInput): string {
  const startDay = today({ instant: start, timeZone });
  if (hidden) {
    const weekday = formatWeekdayInSentence({ day: startDay, locale });
    const startTime = toTimeOfDay({ instant: start, timeZone });
    const time = formatTimeOfDay({ time: startTime });
    if (eventTimeBlockId) {
      return m.notification_hidden_time_block_cancelled_title(
        { weekday, time },
        { locale },
      );
    }
    const date = formatDayMonthShort({ day: startDay, locale });
    return m.notification_hidden_event_cancelled_title(
      { weekday, date, time },
      { locale },
    );
  }
  const day = formatDayLabel({ day: startDay, locale });
  return m.notification_event_cancelled_title({ eventTitle, day }, { locale });
}

/** N9 on the bell's catalog keys: the frozen Shift lines, then My schedule. */
function eventCancelledContent({
  payload,
  locale,
}: EventCancelledContentInput): EmailContent {
  const options = { locale };
  const { churchName, churchTimezone } = payload;
  const firstName = payload.recipientFirstName.trim();
  const title = eventCancelledTitle({ ...payload, locale });
  return {
    subject: title,
    greeting: firstName
      ? m.email_greeting_notification({ firstName }, options)
      : m.email_greeting_transactional({}, options),
    heading: title,
    facts: [m.notification_event_cancelled_body({}, options)],
    list: payload.shifts.map((shift) => {
      const line = { ...shift, churchTimezone, locale };
      // Hidden: the Volunteer's own Ministry and Role, nothing of the Event.
      return payload.hidden
        ? formatShiftLine({
            ...line,
            eventTitle: shift.ministryName,
            sectorName: undefined,
          })
        : formatShiftLine(line);
    }),
    action: {
      label: m.notification_event_cancelled_action({}, options),
      url: payload.actionUrl,
    },
    footer: m.email_footer_membership({ churchName }, options),
  };
}

/** N8 on the bell's catalog keys: the Shift kept, the reply, the Assignment page. */
function swapRequestAnsweredContent({
  payload,
  locale,
}: SwapRequestAnsweredContentInput): EmailContent {
  const options = { locale };
  const firstName = payload.recipientFirstName.trim();
  const title = m.notification_swap_request_answered_title({}, options);
  const keptLine = m.notification_swap_request_answered_body(
    { leaderName: payload.leaderName },
    options,
  );
  const shiftLine = formatShiftLine({
    ...payload.shift,
    churchTimezone: payload.churchTimezone,
    locale,
  });
  const askAgainLine = m.notification_swap_request_answered_ask_again(
    {},
    options,
  );
  const replyLine = m.notification_swap_request_answered_reply(
    { reply: payload.reply ?? '' },
    options,
  );
  return {
    subject: title,
    greeting: firstName
      ? m.email_greeting_notification({ firstName }, options)
      : m.email_greeting_transactional({}, options),
    heading: title,
    facts: payload.reply
      ? [keptLine, shiftLine, replyLine, askAgainLine]
      : [keptLine, shiftLine, askAgainLine],
    action: {
      label: m.notification_swap_request_answered_action({}, options),
      url: payload.actionUrl,
    },
    footer: m.email_footer_membership(
      { churchName: payload.churchName },
      options,
    ),
  };
}

/** Covered requester on the bell's catalog keys: who took them off, the message, My schedule. */
function swapRequestCoveredContent({
  payload,
  locale,
}: SwapRequestCoveredContentInput): EmailContent {
  const options = { locale };
  const firstName = payload.recipientFirstName.trim();
  const title = m.notification_swap_request_covered_title({}, options);
  const shift = formatShiftLine({
    ...payload.shift,
    churchTimezone: payload.churchTimezone,
    locale,
  });
  const coveredLine = m.notification_swap_request_covered_body(
    { leaderName: payload.leaderName, shift },
    options,
  );
  return {
    subject: title,
    greeting: firstName
      ? m.email_greeting_notification({ firstName }, options)
      : m.email_greeting_transactional({}, options),
    heading: title,
    facts: payload.message
      ? [
          coveredLine,
          m.notification_swap_request_message(
            { message: payload.message },
            options,
          ),
        ]
      : [coveredLine],
    action: {
      label: m.notification_swap_request_covered_action({}, options),
      url: payload.actionUrl,
    },
    footer: m.email_footer_membership(
      { churchName: payload.churchName },
      options,
    ),
  };
}

/** Newly placed on the bell's catalog keys: the Shift, the message, the Assignment page. */
function swapRequestPlacedContent({
  payload,
  locale,
}: SwapRequestPlacedContentInput): EmailContent {
  const options = { locale };
  const firstName = payload.recipientFirstName.trim();
  const title = m.notification_swap_request_placed_title(
    { ministryName: payload.ministryName },
    options,
  );
  const shiftLine = formatShiftLine({
    ...payload.shift,
    churchTimezone: payload.churchTimezone,
    locale,
  });
  return {
    subject: title,
    greeting: firstName
      ? m.email_greeting_notification({ firstName }, options)
      : m.email_greeting_transactional({}, options),
    heading: title,
    facts: payload.message
      ? [
          shiftLine,
          m.notification_swap_request_message(
            { message: payload.message },
            options,
          ),
        ]
      : [shiftLine],
    action: {
      label: m.notification_swap_request_placed_action({}, options),
      url: payload.actionUrl,
    },
    footer: m.email_footer_membership(
      { churchName: payload.churchName },
      options,
    ),
  };
}
