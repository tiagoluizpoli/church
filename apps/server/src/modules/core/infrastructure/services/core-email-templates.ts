import { m } from '@church/i18n/messages';
import { formatInstant } from '@lunalabs/time';
import type {
  EmailAction,
  EmailContent,
} from '../../domain/contracts/infrastructure/email-layout';
import type { CoreEmailPayload } from '../../domain/contracts/infrastructure/email-sender';
import type {
  AccountDeletedContentInput,
  EmailTemplates,
  GreetingInput,
  InvitationContentInput,
  MinistryAddedContentInput,
  MinistryInvitationContentInput,
  MinistryLeaderLevelChangedContentInput,
  MinistryOfferContentInput,
  MinistryOfferLinesInput,
  MinistryRemovedContentInput,
  OwnershipActionInput,
  OwnershipTransferCancelledContentInput,
  OwnershipTransferCompletedContentInput,
  OwnershipTransferStartedContentInput,
  PasswordResetContentInput,
  SenderNameInput,
  TransferDigestContentInput,
  VerificationCodeContentInput,
  WithChurchPlaceInput,
} from '../../domain/contracts/infrastructure/email-templates';
import { formatEmailDuration } from './email-layout';
import { formatShiftLine } from './email-shift-line';

/** Core's wording, one template per kind it sends. */
export const coreEmailTemplates: EmailTemplates<CoreEmailPayload> = {
  'invitation.verification-code': { content: verificationCodeContent },
  'auth.password-reset': { content: passwordResetContent },
  'auth.account-deleted': { content: accountDeletedContent },
  'invitation.chained': { content: invitationContent },
  'invitation.church-bootstrap': { content: invitationContent },
  'invitation.ministry': { content: ministryInvitationContent },
  'ministry.removed': { content: ministryRemovedContent },
  'ministry.added': { content: ministryAddedContent },
  'ministry.leader-level-changed': {
    content: ministryLeaderLevelChangedContent,
  },
  'transfer.ministry-digest': { content: transferDigestContent },
  'transfer.leaderless-ministry': { content: transferDigestContent },
  'ownership-transfer.started': { content: ownershipTransferStartedContent },
  'ownership-transfer.completed': {
    content: ownershipTransferCompletedContent,
  },
  'ownership-transfer.cancelled': {
    content: ownershipTransferCancelledContent,
  },
};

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

/** N1: T1's inviter-led offer, greeted by name, with the Church's place. */
function ministryInvitationContent({
  payload,
  locale,
}: MinistryInvitationContentInput): EmailContent {
  const options = { locale };
  const { churchName } = payload;
  const { recipientFirstName } = payload;
  const base = {
    greeting: greetingOf({ recipientFirstName, locale }),
    footer: m.email_footer_membership({ churchName }, options),
  };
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

/** Added to a Ministry on the bell's catalog keys: who added them, as leader or with which Roles, Início. */
function ministryAddedContent({
  payload,
  locale,
}: MinistryAddedContentInput): EmailContent {
  const options = { locale };
  const { recipientFirstName } = payload;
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
    greeting: greetingOf({ recipientFirstName, locale }),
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
  const { recipientFirstName } = payload;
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
    greeting: greetingOf({ recipientFirstName, locale }),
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
  const { recipientFirstName } = payload;
  const names = { ministryName: payload.ministryName };
  const leader = payload.ministryAccessLevel === 'leader';
  const title = leader
    ? m.notification_ministry_leader_level_leader_title(names, options)
    : m.notification_ministry_leader_level_volunteer_title(names, options);
  const leaderBody = payload.peopleOnly
    ? m.notification_ministry_leader_level_leader_body_scheduling_off
    : m.notification_ministry_leader_level_leader_body;
  return {
    subject: title,
    greeting: greetingOf({ recipientFirstName, locale }),
    heading: title,
    facts: [
      leader
        ? leaderBody({}, options)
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

/** The last email of an Account deletion; nothing to open. */
function accountDeletedContent({
  payload,
  locale,
  appName,
}: AccountDeletedContentInput): EmailContent {
  const options = { locale };
  const { to: email, privacyEmail } = payload;
  return {
    subject: m.email_account_deleted_subject({ appName }, options),
    greeting: m.email_greeting_transactional({}, options),
    heading: m.email_account_deleted_heading({}, options),
    facts: [
      m.email_account_deleted_body({ email }, options),
      m.email_account_deleted_kept({}, options),
      m.email_account_deleted_privacy({ privacyEmail }, options),
    ],
    footer: m.email_footer_account_deleted({ email, appName }, options),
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

/** Who sent the offer, or "Conta excluída" once they deleted their account. */
function senderName({ offer, locale }: SenderNameInput): string {
  return offer.inviterName ?? m.person_deleted_account({}, { locale });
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
  const { churchName, ministryName } = offer;
  const inviterName = senderName({ offer, locale });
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
  const { churchName, ministryName, roleNames } = offer;
  const inviterName = senderName({ offer, locale });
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
  // An Account deletion's notice names nobody and says why (spec #1545, section 7).
  const { accountDeleted } = payload;
  const subject = accountDeleted
    ? m.email_account_deleted_digest_subject({ ministryName }, options)
    : m.email_transfer_digest_subject({ volunteerName, ministryName }, options);
  const { withdrawnAssignments } = payload;
  const list = (withdrawnAssignments ?? []).map((line) =>
    formatShiftLine({ ...line, churchTimezone, locale }),
  );
  const noShifts = accountDeleted
    ? m.email_account_deleted_digest_no_assignments({}, options)
    : withdrawnAssignments
      ? m.email_transfer_digest_no_assignments({}, options)
      : m.email_transfer_digest_moved({}, options);
  const withdrawals: [string] | [string, string] =
    list.length > 0
      ? [
          accountDeleted
            ? m.email_account_deleted_digest_body({}, options)
            : m.email_transfer_digest_body({}, options),
          m.email_transfer_digest_timezone(
            { timeZone: churchTimezone },
            options,
          ),
        ]
      : [noShifts];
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
    // Nothing said of shifts, so no way to them either: that page is off.
    ...(withdrawnAssignments && {
      action: {
        label: m.email_transfer_digest_action({}, options),
        url: payload.actionUrl,
      },
    }),
    footer: m.email_footer_membership({ churchName }, options),
  };
}

/** The greeting by first name, or the plain one when there is none. */
function greetingOf({ recipientFirstName, locale }: GreetingInput): string {
  const firstName = recipientFirstName.trim();
  const options = { locale };
  return firstName
    ? m.email_greeting_notification({ firstName }, options)
    : m.email_greeting_transactional({}, options);
}

/** The receiver's Acesso tab, or the People list once they have left the Church. */
function ownershipActionOf({
  payload,
  locale,
}: OwnershipActionInput): EmailAction {
  const { receiverMemberId, actionUrl } = payload;
  const label = receiverMemberId
    ? m.email_ownership_action({}, { locale })
    : m.email_ownership_people_action({}, { locale });
  return { label, url: actionUrl };
}

/** To the Owner who asked: who, when, how to cancel, and what to do if it was not them. */
function ownershipTransferStartedContent({
  payload,
  locale,
}: OwnershipTransferStartedContentInput): EmailContent {
  const options = { locale };
  const { churchName, receiverName, recipientFirstName } = payload;
  const effectiveAt = formatInstant({
    instant: payload.effectiveAt,
    timeZone: payload.churchTimezone,
  });
  const subject = m.email_ownership_started_subject(
    { churchName, receiverName },
    options,
  );
  return {
    subject,
    greeting: greetingOf({ recipientFirstName, locale }),
    heading: subject,
    facts: [
      m.email_ownership_started_when({ receiverName, effectiveAt }, options),
      m.email_ownership_started_cancel({ receiverName }, options),
      m.email_ownership_started_not_you({}, options),
    ],
    action: ownershipActionOf({ payload, locale }),
    footer: m.email_footer_membership({ churchName }, options),
  };
}

/** To the Owner who asked, now an Administrador: the receiver is the Owner. */
function ownershipTransferCompletedContent({
  payload,
  locale,
}: OwnershipTransferCompletedContentInput): EmailContent {
  const options = { locale };
  const { churchName, receiverName, recipientFirstName } = payload;
  const subject = m.email_ownership_completed_subject(
    { churchName, receiverName },
    options,
  );
  return {
    subject,
    greeting: greetingOf({ recipientFirstName, locale }),
    heading: subject,
    facts: [m.notification_ownership_completed_requester_body({}, options)],
    action: ownershipActionOf({ payload, locale }),
    footer: m.email_footer_membership({ churchName }, options),
  };
}

/** To the Owner who asked, on the bell's words: why it was cancelled, and by whom. */
function ownershipTransferCancelledContent({
  payload,
  locale,
}: OwnershipTransferCancelledContentInput): EmailContent {
  const options = { locale };
  const { churchName, receiverName, cancelledByName, recipientFirstName } =
    payload;
  const subject = m.email_ownership_cancelled_subject(
    { churchName, receiverName },
    options,
  );
  const why = {
    // biome-ignore lint/style/useNamingConvention: the stored cancel reason is snake_case
    by_owner: () =>
      cancelledByName
        ? m.notification_ownership_cancelled_by_name(
            { name: cancelledByName },
            options,
          )
        : m.notification_ownership_cancelled_by_you({}, options),
    // biome-ignore lint/style/useNamingConvention: the stored cancel reason is snake_case
    owner_changed: () =>
      m.notification_ownership_cancelled_owner_changed({}, options),
    // biome-ignore lint/style/useNamingConvention: the stored cancel reason is snake_case
    receiver_left: () =>
      m.notification_ownership_cancelled_receiver_left(
        { receiverName },
        options,
      ),
  }[payload.cancelReason];
  return {
    subject,
    greeting: greetingOf({ recipientFirstName, locale }),
    heading: subject,
    facts: [why()],
    action: ownershipActionOf({ payload, locale }),
    footer: m.email_footer_membership({ churchName }, options),
  };
}
