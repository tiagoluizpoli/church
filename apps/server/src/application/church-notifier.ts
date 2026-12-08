import type { ChurchRecipient } from '../domain/contracts/application/church-notifications';
import type {
  RegisterChurchSinksInput,
  TemplatesByKind,
  TransferDigestEmailInput,
} from '../domain/contracts/application/church-notifier';
import type { EmailRecipientAddress } from '../domain/contracts/application/email-notification-sink';
import type {
  RegisteredSink,
  SinkRegistration,
} from '../domain/contracts/application/notifier';
import type { EmailPayload } from '../domain/contracts/infrastructure/email-sender';
import {
  type AvailabilityDeliveryFacts,
  availabilityNotificationDataSchema,
  cycleReadyToPrepareNotificationDataSchema,
  eventCancelledNotificationDataSchema,
  eventChangedNotificationDataSchema,
  ministryAddedNotificationDataSchema,
  ministryInvitationNotificationDataSchema,
  ministryLeaderLevelChangedNotificationDataSchema,
  ministryRemovedNotificationDataSchema,
  type NotificationDeliveryData,
  type NotificationPayload,
  type NotificationRequestKind,
  schedulePublishedNotificationDataSchema,
  scheduleUpdatedNotificationDataSchema,
  swapRequestAnsweredNotificationDataSchema,
  swapRequestCoveredNotificationDataSchema,
  swapRequestNotificationDataSchema,
  swapRequestPlacedNotificationDataSchema,
} from '../domain/notification-kinds';
import { recipientLocale } from '../domain/services/notifications/recipient-locale';
import { registerSink } from './notifier';

/** The registered sinks; a row's `channelOutcomes` is keyed by these. */
export const CHURCH_SINK_NAMES = { email: 'email', inbox: 'inbox' } as const;

/** The drainer resolves `data` from the row's own kind, so each template only
 * ever receives its kind's facts. */
function byKind<TAddress, TContent>(
  templates: TemplatesByKind<TAddress, TContent>,
): SinkRegistration<
  ChurchRecipient,
  NotificationRequestKind,
  NotificationDeliveryData,
  TAddress,
  TContent
>['templates'] {
  return templates as SinkRegistration<
    ChurchRecipient,
    NotificationRequestKind,
    NotificationDeliveryData,
    TAddress,
    TContent
  >['templates'];
}

/** One private email per recipient: never a shared recipient list. */
function transferDigestEmail({
  kind,
  data,
  address,
}: TransferDigestEmailInput): EmailPayload {
  return { kind, to: [address.email], ...data };
}

/**
 * Registers the email and inbox sinks once. Each lookup searches only within
 * the recipient's Church, so a non-member gets nothing on either channel.
 */
export function registerChurchSinks({
  config,
  churchRepository,
  emailSink,
  inboxSink,
}: RegisterChurchSinksInput): RegisteredSink<
  ChurchRecipient,
  NotificationRequestKind,
  NotificationDeliveryData
>[] {
  const email = registerSink<
    ChurchRecipient,
    NotificationRequestKind,
    NotificationDeliveryData,
    EmailRecipientAddress,
    EmailPayload
  >({
    name: CHURCH_SINK_NAMES.email,
    enabled: config.notifications.email.enabled,
    lookup: async ({ to }) => {
      const contact = await churchRepository.findMemberContact({
        id: to.churchId,
        userId: to.userId,
      });
      return contact === null
        ? null
        : {
            email: contact.email,
            firstName: contact.name.trim().split(/\s+/)[0] ?? '',
            locale: recipientLocale({
              recipient: to,
              defaultLocale: config.defaultLocale,
            }),
          };
    },
    templates: byKind<EmailRecipientAddress, EmailPayload>({
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      ministry_invitation: ({ data, address }) => ({
        kind: 'invitation.ministry',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        churchLocality: data.churchLocality,
        recipientFirstName: address.firstName,
        inviterName: data.inviterName,
        ministryName: data.ministryName,
        ministryAccessLevel: data.ministryAccessLevel,
        roleNames: data.roleNames,
        expiresAt: data.expiresAt,
        churchTimezone: data.churchTimezone,
        redemptionUrl: data.redemptionUrl,
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      availability_opened: ({ data, address }) => ({
        kind: 'availability.opened',
        to: address.email,
        recipientFirstName: address.firstName,
        ...availabilityEmailFacts(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      availability_reminder: ({ data, address }) => ({
        kind: 'availability.reminder',
        to: address.email,
        recipientFirstName: address.firstName,
        ...availabilityEmailFacts(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      schedule_published: ({ data, address }) => ({
        kind: 'schedule.published',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        ministryName: data.ministryName,
        cycleName: data.cycleName,
        churchTimezone: data.churchTimezone,
        shifts: data.shifts,
        actionUrl: data.actionUrl,
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      schedule_updated: ({ data, address }) => ({
        kind: 'schedule.updated',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        ministryName: data.ministryName,
        cycleName: data.cycleName,
        churchTimezone: data.churchTimezone,
        changes: data.changes,
        actionUrl: data.actionUrl,
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      cycle_ready_to_prepare: ({ data, address }) => ({
        kind: 'cycle.ready-to-prepare',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        cycleName: data.cycleName,
        cycleStartDate: data.cycleStartDate,
        cycleEndDate: data.cycleEndDate,
        eventCount: data.eventCount,
        ministryNames: data.ministries.map((ministry) => ministry.name),
        actionUrl: data.actionUrl,
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      swap_request: ({ data, address }) => ({
        kind: 'swap.request',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        ministryName: data.ministryName,
        churchTimezone: data.churchTimezone,
        volunteerName: data.volunteerName,
        shift: data.shift,
        note: data.note,
        actionUrl: data.actionUrl,
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      swap_request_answered: ({ data, address }) => ({
        kind: 'swap-request.answered',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        ministryName: data.ministryName,
        leaderName: data.leaderName,
        churchTimezone: data.churchTimezone,
        shift: data.shift,
        reply: data.reply,
        actionUrl: data.actionUrl,
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      swap_request_covered: ({ data, address }) => ({
        kind: 'swap-request.covered',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        ministryName: data.ministryName,
        leaderName: data.leaderName,
        churchTimezone: data.churchTimezone,
        shift: data.shift,
        message: data.message,
        actionUrl: data.actionUrl,
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      swap_request_placed: ({ data, address }) => ({
        kind: 'swap-request.placed',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        ministryName: data.ministryName,
        churchTimezone: data.churchTimezone,
        shift: data.shift,
        message: data.message,
        actionUrl: data.actionUrl,
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      ministry_added: ({ data, address }) => ({
        kind: 'ministry.added',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        ministryName: data.ministryName,
        actorName: data.actorName,
        ministryAccessLevel: data.ministryAccessLevel,
        roleNames: data.roleNames,
        openChecks: data.openChecks ?? [],
        publishedSchedules: data.publishedSchedules ?? [],
        actionUrl: data.actionUrl,
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      ministry_removed: ({ data, address }) => ({
        kind: 'ministry.removed',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        ministryName: data.ministryName,
        actorName: data.actorName,
        message: data.message,
        actionUrl: data.actionUrl,
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      ministry_leader_level_changed: ({ data, address }) => ({
        kind: 'ministry.leader-level-changed',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        ministryName: data.ministryName,
        ministryAccessLevel: data.ministryAccessLevel,
        actionUrl: data.actionUrl,
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      event_changed: ({ data, address }) => ({
        kind: 'event.changed',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        cycleName: data.cycleName,
        eventTitle: data.eventTitle,
        adminName: data.adminName,
        churchTimezone: data.churchTimezone,
        ministryNames: data.ministries.map((ministry) => ministry.name),
        change: data.change,
        hidden: data.hidden,
        eventTimeBlockId: data.eventTimeBlockId,
        actionUrl: data.actionUrl,
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      event_cancelled: ({ data, address }) => ({
        kind: 'event.cancelled',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        eventTitle: data.eventTitle,
        start: data.start,
        churchTimezone: data.churchTimezone,
        shifts: data.shifts,
        hidden: data.hidden,
        eventTimeBlockId: data.eventTimeBlockId,
        actionUrl: data.actionUrl,
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      transfer_ministry_digest: ({ data, address }) =>
        transferDigestEmail({
          kind: 'transfer.ministry-digest',
          data,
          address,
        }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      transfer_leaderless_ministry: ({ data, address }) =>
        transferDigestEmail({
          kind: 'transfer.leaderless-ministry',
          data,
          address,
        }),
    }),
    sink: emailSink,
  });

  const inbox = registerSink<
    ChurchRecipient,
    NotificationRequestKind,
    NotificationDeliveryData,
    ChurchRecipient,
    NotificationPayload
  >({
    name: CHURCH_SINK_NAMES.inbox,
    enabled: config.notifications.inbox.enabled,
    lookup: async ({ to }) =>
      (await churchRepository.findMemberEmail({
        id: to.churchId,
        userId: to.userId,
      })) === null
        ? null
        : to,
    // Transfer kinds are email-only: no template, so the inbox skips them.
    templates: byKind<ChurchRecipient, NotificationPayload>({
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      ministry_invitation: ({ data }) => ({
        kind: 'ministry_invitation',
        data: ministryInvitationNotificationDataSchema.parse(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      availability_opened: ({ data }) => ({
        kind: 'availability_opened',
        data: availabilityNotificationDataSchema.parse(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      availability_reminder: ({ data }) => ({
        kind: 'availability_reminder',
        data: availabilityNotificationDataSchema.parse(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      schedule_published: ({ data }) => ({
        kind: 'schedule_published',
        data: schedulePublishedNotificationDataSchema.parse(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      schedule_updated: ({ data }) => ({
        kind: 'schedule_updated',
        data: scheduleUpdatedNotificationDataSchema.parse(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      cycle_ready_to_prepare: ({ data }) => ({
        kind: 'cycle_ready_to_prepare',
        data: cycleReadyToPrepareNotificationDataSchema.parse(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      swap_request: ({ data }) => ({
        kind: 'swap_request',
        data: swapRequestNotificationDataSchema.parse(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      swap_request_answered: ({ data }) => ({
        kind: 'swap_request_answered',
        data: swapRequestAnsweredNotificationDataSchema.parse(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      swap_request_covered: ({ data }) => ({
        kind: 'swap_request_covered',
        data: swapRequestCoveredNotificationDataSchema.parse(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      swap_request_placed: ({ data }) => ({
        kind: 'swap_request_placed',
        data: swapRequestPlacedNotificationDataSchema.parse(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      ministry_added: ({ data }) => ({
        kind: 'ministry_added',
        data: ministryAddedNotificationDataSchema.parse(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      ministry_removed: ({ data }) => ({
        kind: 'ministry_removed',
        data: ministryRemovedNotificationDataSchema.parse(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      ministry_leader_level_changed: ({ data }) => ({
        kind: 'ministry_leader_level_changed',
        data: ministryLeaderLevelChangedNotificationDataSchema.parse(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      event_changed: ({ data }) => ({
        kind: 'event_changed',
        data: eventChangedNotificationDataSchema.parse(data),
      }),
      // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
      event_cancelled: ({ data }) => ({
        kind: 'event_cancelled',
        data: eventCancelledNotificationDataSchema.parse(data),
      }),
    }),
    sink: inboxSink,
  });

  return [email, inbox];
}

/** The facts both availability emails render. */
function availabilityEmailFacts(data: AvailabilityDeliveryFacts) {
  return {
    churchName: data.churchName,
    churchLogoUrl: data.churchLogoUrl,
    churchAccent: data.churchAccent,
    ministryName: data.ministryName,
    cycleName: data.cycleName,
    cycleStartDate: data.cycleStartDate,
    cycleEndDate: data.cycleEndDate,
    // Frozen pre-deep-link facts still carry the retired dashboard URL.
    actionUrl: data.checkId
      ? data.actionUrl
      : new URL('/app/availability', data.actionUrl).href,
    shiftCount: data.shiftCount,
    answerBy: data.answerBy,
    deadlinePassed: data.deadlinePassed,
  };
}
