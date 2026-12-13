import { PLATFORM_ACCENT } from '@church/domain-rules/email-accent';
import { m } from '@church/i18n/messages';
import {
  formatCalendarDay,
  formatDayLabel,
  formatDayMonthShort,
  formatInstant,
  formatTimeOfDay,
  formatWeekdayInSentence,
  today,
  toTimeOfDay,
} from '@lunalabs/time';
import type {
  EmailContent,
  EmailCredit,
  EmailIdentity,
} from '../../domain/contracts/infrastructure/email-layout';
import type {
  EmailPayload,
  PasswordResetEmail,
  PreparedEmail,
  SchedulePublishedEmail,
} from '../../domain/contracts/infrastructure/email-sender';
import type {
  AvailabilityFactLinesInput,
  CycleReadyToPrepareContentInput,
  EventCancelledContentInput,
  EventCancelledTitleInput,
  EventChangedContentInput,
  EventMoveImpactLineInput,
  InvitationContentInput,
  MemberNotificationContentInput,
  MinistryAddedContentInput,
  MinistryLeaderLevelChangedContentInput,
  MinistryOfferContentInput,
  MinistryOfferLinesInput,
  MinistryRemovedContentInput,
  PasswordResetContentInput,
  PrepareEmailFromInput,
  PrepareLayoutEmailInput,
  SwapRequestAnsweredContentInput,
  SwapRequestCoveredContentInput,
  SwapRequestPlacedContentInput,
  TransferDigestContentInput,
  VerificationCodeContentInput,
  WithChurchPlaceInput,
} from '../../domain/contracts/infrastructure/email-templates';
import {
  emailSender,
  formatEmailDuration,
  renderEmailLayout,
} from './email-layout';
import { formatEventWhen, formatShiftLine } from './email-shift-line';

/**
 * The one renderer every EmailSender adapter prepares with, so capture and
 * Resend agree on content. Every kind renders on the shared layout, with plain
 * text and the Church sender (the app name for church-less kinds).
 */
export function prepareEmail({
  payload,
  from,
  locale = 'en',
  appName,
  platform = {},
}: PrepareEmailFromInput): PreparedEmail {
  const platformIdentity: EmailIdentity = {
    displayName: appName,
    logoUrl: platform.logoUrl,
    accent: PLATFORM_ACCENT,
  };
  const credit: EmailCredit = { appName, siteUrl: platform.siteUrl };
  // Password reset is an account email: platform identity, never the credit.
  const layoutEmail = (
    input: Omit<PrepareLayoutEmailInput, 'identity' | 'credit'>,
  ) =>
    prepareLayoutEmail({
      ...input,
      identity:
        input.payload.kind === 'auth.password-reset'
          ? platformIdentity
          : churchIdentity(input.payload),
      credit: input.payload.kind === 'auth.password-reset' ? undefined : credit,
    });
  const sender = (displayName: string) =>
    emailSender({ displayName, configuredFrom: from });
  switch (payload.kind) {
    case 'invitation.verification-code':
      return layoutEmail({
        payload,
        locale,
        from: sender(payload.churchName),
        content: verificationCodeContent({ payload, locale }),
      });
    case 'auth.password-reset':
      return layoutEmail({
        payload,
        locale,
        from: sender(appName),
        content: passwordResetContent({ payload, locale, appName }),
      });
    case 'invitation.chained':
    case 'invitation.church-bootstrap':
      return layoutEmail({
        payload,
        locale,
        from: sender(payload.churchName),
        content: invitationContent({ payload, locale }),
      });
    case 'invitation.ministry':
    case 'availability.opened':
    case 'availability.reminder':
    case 'schedule.published':
    case 'schedule.updated':
    case 'swap.request':
      return layoutEmail({
        payload,
        locale,
        from: sender(payload.churchName),
        content: memberNotificationContent({ payload, locale }),
      });
    case 'cycle.ready-to-prepare':
      return layoutEmail({
        payload,
        locale,
        from: sender(payload.churchName),
        content: cycleReadyToPrepareContent({ payload, locale }),
      });
    case 'event.changed':
      return layoutEmail({
        payload,
        locale,
        from: sender(payload.churchName),
        content: eventChangedContent({ payload, locale }),
      });
    case 'event.cancelled':
      return layoutEmail({
        payload,
        locale,
        from: sender(payload.churchName),
        content: eventCancelledContent({ payload, locale }),
      });
    case 'swap-request.answered':
      return layoutEmail({
        payload,
        locale,
        from: sender(payload.churchName),
        content: swapRequestAnsweredContent({ payload, locale }),
      });
    case 'swap-request.covered':
      return layoutEmail({
        payload,
        locale,
        from: sender(payload.churchName),
        content: swapRequestCoveredContent({ payload, locale }),
      });
    case 'swap-request.placed':
      return layoutEmail({
        payload,
        locale,
        from: sender(payload.churchName),
        content: swapRequestPlacedContent({ payload, locale }),
      });
    case 'ministry.removed':
      return layoutEmail({
        payload,
        locale,
        from: sender(payload.churchName),
        content: ministryRemovedContent({ payload, locale }),
      });
    case 'ministry.added':
      return layoutEmail({
        payload,
        locale,
        from: sender(payload.churchName),
        content: ministryAddedContent({ payload, locale }),
      });
    case 'ministry.leader-level-changed':
      return layoutEmail({
        payload,
        locale,
        from: sender(payload.churchName),
        content: ministryLeaderLevelChangedContent({ payload, locale }),
      });
    case 'transfer.ministry-digest':
    case 'transfer.leaderless-ministry':
      return layoutEmail({
        payload,
        locale,
        from: sender(payload.churchName),
        content: transferDigestContent({ payload, locale }),
      });
    default: {
      const unhandled: never = payload;
      throw new Error(`No email template for ${JSON.stringify(unhandled)}`);
    }
  }
}

/** The Church's own band; an unset accent is the app's default brand colour. */
function churchIdentity(
  payload: Exclude<EmailPayload, PasswordResetEmail>,
): EmailIdentity {
  return {
    displayName: payload.churchName,
    logoUrl: payload.churchLogoUrl ?? undefined,
    accent: payload.churchAccent ?? PLATFORM_ACCENT,
  };
}

/** A kind on the shared layout: HTML and text from the same content. */
export function prepareLayoutEmail({
  payload,
  locale,
  from,
  content,
  identity,
  credit,
}: PrepareLayoutEmailInput): PreparedEmail {
  const { subject, html, text } = renderEmailLayout({
    content,
    locale,
    identity,
    credit,
  });
  return {
    payload,
    locale,
    request: { from, to: payload.to, subject, html, text },
  };
}

/** T2: the code leads; no action, since there is nothing to open. */
function verificationCodeContent({
  payload,
  locale,
}: VerificationCodeContentInput): EmailContent {
  const options = { locale };
  const { code, churchName, to } = payload;
  const duration = formatEmailDuration({
    duration: payload.codeLifetime,
    locale,
  });
  return {
    subject: m.email_verification_code_subject({ code, churchName }, options),
    greeting: m.email_greeting_transactional({}, options),
    heading: m.email_verification_code_heading({ code }, options),
    facts: [
      m.email_verification_code_body({ churchName }, options),
      m.email_verification_code_expires({ duration }, options),
    ],
    footer: m.email_footer_invitation({ email: to, churchName }, options),
  };
}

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
  if (payload.kind === 'invitation.ministry') {
    return withChurchPlace({
      content: {
        ...base,
        ...ministryOfferContent({ offer: payload, locale }),
        action: {
          label: m.notification_ministry_invitation_action({}, options),
          url: payload.redemptionUrl,
        },
      },
      payload,
      locale,
    });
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

/** Added to a Ministry on the bell's catalog keys: who added them, as leader or with which Roles, Início. */
function ministryAddedContent({
  payload,
  locale,
}: MinistryAddedContentInput): EmailContent {
  const options = { locale };
  const firstName = payload.recipientFirstName.trim();
  const title = m.notification_ministry_added_title(
    { ministryName: payload.ministryName },
    options,
  );
  const { actorName, roleNames } = payload;
  const addedLine =
    payload.ministryAccessLevel === 'leader'
      ? m.notification_ministry_added_body_leader({ actorName }, options)
      : roleNames.length > 0
        ? m.notification_ministry_added_body_roles(
            {
              actorName,
              roleNames: new Intl.ListFormat(locale, {
                type: 'conjunction',
              }).format(roleNames),
            },
            options,
          )
        : m.notification_ministry_added_body_volunteer({ actorName }, options);
  return {
    subject: title,
    greeting: firstName
      ? m.email_greeting_notification({ firstName }, options)
      : m.email_greeting_transactional({}, options),
    heading: title,
    facts: [addedLine],
    ...ministryAddedOpenList({ payload, locale }),
    action: {
      label: m.notification_ministry_added_action({}, options),
      url: payload.actionUrl,
    },
    footer: m.email_footer_membership(
      { churchName: payload.churchName },
      options,
    ),
  };
}

/** One line per open check and published Schedule; nothing when none is open. */
function ministryAddedOpenList({
  payload,
  locale,
}: MinistryAddedContentInput): Pick<EmailContent, 'list'> {
  const options = { locale };
  const list = [
    ...payload.openChecks.map(({ cycleName }) =>
      m.notification_ministry_added_open_check({ cycleName }, options),
    ),
    ...payload.publishedSchedules.map(({ cycleName }) =>
      m.notification_ministry_added_published_schedule({ cycleName }, options),
    ),
  ];
  return list.length > 0 ? { list } : {};
}

/** Removed from a Ministry on the bell's catalog keys: who removed them, the message, Início. */
function ministryRemovedContent({
  payload,
  locale,
}: MinistryRemovedContentInput): EmailContent {
  const options = { locale };
  const firstName = payload.recipientFirstName.trim();
  const title = m.notification_ministry_removed_title(
    { ministryName: payload.ministryName },
    options,
  );
  const removedLine = m.notification_ministry_removed_body(
    { actorName: payload.actorName },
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
          removedLine,
          m.notification_ministry_removed_message(
            { message: payload.message },
            options,
          ),
        ]
      : [removedLine],
    action: {
      label: m.notification_ministry_removed_action({}, options),
      url: payload.actionUrl,
    },
    footer: m.email_footer_membership(
      { churchName: payload.churchName },
      options,
    ),
  };
}

/** Made leader or volunteer, on the bell's catalog keys: the new level in plain words, Início. */
function ministryLeaderLevelChangedContent({
  payload,
  locale,
}: MinistryLeaderLevelChangedContentInput): EmailContent {
  const options = { locale };
  const firstName = payload.recipientFirstName.trim();
  const names = { ministryName: payload.ministryName };
  const leader = payload.ministryAccessLevel === 'leader';
  const title = leader
    ? m.notification_ministry_leader_level_leader_title(names, options)
    : m.notification_ministry_leader_level_volunteer_title(names, options);
  return {
    subject: title,
    greeting: firstName
      ? m.email_greeting_notification({ firstName }, options)
      : m.email_greeting_transactional({}, options),
    heading: title,
    facts: [
      leader
        ? m.notification_ministry_leader_level_leader_body({}, options)
        : m.notification_ministry_leader_level_volunteer_body({}, options),
    ],
    action: {
      label: m.notification_ministry_leader_level_changed_action({}, options),
      url: payload.actionUrl,
    },
    footer: m.email_footer_membership(
      { churchName: payload.churchName },
      options,
    ),
  };
}

/** T3: no Church; the action opens the supplied reset URL. */
function passwordResetContent({
  payload,
  locale,
  appName,
}: PasswordResetContentInput): EmailContent {
  const options = { locale };
  const { to: email, resetUrl } = payload;
  const duration = formatEmailDuration({
    duration: payload.linkLifetime,
    locale,
  });
  return {
    subject: m.email_password_reset_subject({ appName }, options),
    greeting: m.email_greeting_transactional({}, options),
    heading: m.email_password_reset_heading({}, options),
    facts: [
      m.email_password_reset_body({ email }, options),
      m.email_password_reset_ignore({}, options),
      m.email_password_reset_expires({ duration }, options),
    ],
    action: {
      label: m.email_password_reset_action({}, options),
      url: resetUrl,
    },
    footer: m.email_footer_password_reset({ email, appName }, options),
  };
}

/** T1: ChurchAdmin-only (bootstrap) and paired Ministry invitations. */
function invitationContent({
  payload,
  locale,
}: InvitationContentInput): EmailContent {
  return withChurchPlace({
    content: invitationBody({ payload, locale }),
    payload,
    locale,
  });
}

/** Tells a same-named Church apart, as the select-church screen does. */
function withChurchPlace({
  content,
  payload,
  locale,
}: WithChurchPlaceInput): EmailContent {
  const { churchName, churchLocality } = payload;
  if (!churchLocality) return content;
  const placeLine = m.email_invitation_church_place(
    { churchName, locality: churchLocality },
    { locale },
  );
  return { ...content, facts: [placeLine, ...content.facts] };
}

function invitationBody({
  payload,
  locale,
}: InvitationContentInput): EmailContent {
  const options = { locale };
  const { to, churchName, churchTimezone, redemptionUrl } = payload;
  const expiresAt = formatInstant({
    instant: payload.expiresAt,
    timeZone: churchTimezone,
  });
  const common = {
    greeting: m.email_greeting_transactional({}, options),
    action: {
      label: m.email_invitation_accept({}, options),
      url: redemptionUrl,
    },
    footer: m.email_footer_invitation({ email: to, churchName }, options),
  };
  const expires = m.email_invitation_expires({ expiresAt }, options);
  if (payload.kind === 'invitation.church-bootstrap') {
    const title = m.email_invitation_admin_title({ churchName }, options);
    return {
      ...common,
      subject: title,
      heading: title,
      facts: [m.email_invitation_admin_body({ churchName }, options), expires],
      // An upgraded pair: each retained Ministry offer, on one line.
      list: (payload.ministryOffers ?? []).map((offer) =>
        ministryOfferLines({ offer: { ...offer, churchName }, locale }).join(
          ' ',
        ),
      ),
    };
  }
  return { ...common, ...ministryOfferContent({ offer: payload, locale }) };
}

/** T1 and N1 share the inviter-led lead/serve offer: title, body, Roles, expiry. */
function ministryOfferContent({
  offer,
  locale,
}: MinistryOfferContentInput): Pick<
  EmailContent,
  'subject' | 'heading' | 'facts'
> {
  const options = { locale };
  const { churchName, ministryName, inviterName } = offer;
  const input = { churchName, ministryName, inviterName };
  const title =
    offer.ministryAccessLevel === 'leader'
      ? m.email_invitation_lead_title(input, options)
      : m.email_invitation_serve_title(input, options);
  const expires = m.email_invitation_expires(
    {
      expiresAt: formatInstant({
        instant: offer.expiresAt,
        timeZone: offer.churchTimezone,
      }),
    },
    options,
  );
  return {
    subject: title,
    heading: title,
    facts: [...ministryOfferLines({ offer, locale }), expires],
  };
}

/** The inviter-led lead/serve line, then its Roles when there are any. */
function ministryOfferLines({
  offer,
  locale,
}: MinistryOfferLinesInput): [string] | [string, string] {
  const options = { locale };
  const { churchName, ministryName, inviterName, roleNames } = offer;
  const input = { churchName, ministryName, inviterName };
  const body =
    offer.ministryAccessLevel === 'leader'
      ? m.email_invitation_lead_body_inviter(input, options)
      : m.email_invitation_serve_body_inviter(input, options);
  if (roleNames.length === 0) return [body];
  return [
    body,
    m.email_invitation_roles({ roles: roleNames.join(', ') }, options),
  ];
}

/** N11–12: both kinds share the digest; the leaderless escalation adds why
 * the recipient got it. Never names the destination Church. */
function transferDigestContent({
  payload,
  locale,
}: TransferDigestContentInput): EmailContent {
  const options = { locale };
  const { churchName, churchTimezone, ministryName, volunteerName } = payload;
  const subject = m.email_transfer_digest_subject(
    { volunteerName, ministryName },
    options,
  );
  const list = payload.withdrawnAssignments.map((line) =>
    formatShiftLine({ ...line, churchTimezone, locale }),
  );
  const withdrawals: [string] | [string, string] =
    list.length > 0
      ? [
          m.email_transfer_digest_body({}, options),
          m.email_transfer_digest_timezone(
            { timeZone: churchTimezone },
            options,
          ),
        ]
      : [m.email_transfer_digest_no_assignments({}, options)];
  return {
    subject,
    greeting: m.email_greeting_notification(
      { firstName: payload.recipientFirstName },
      options,
    ),
    heading: subject,
    facts:
      payload.kind === 'transfer.leaderless-ministry'
        ? [
            ...withdrawals,
            m.email_transfer_leaderless_body({ ministryName }, options),
          ]
        : withdrawals,
    list,
    action: {
      label: m.email_transfer_digest_action({}, options),
      url: payload.actionUrl,
    },
    footer: m.email_footer_membership({ churchName }, options),
  };
}
