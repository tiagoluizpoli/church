import type { ChurchRecipient } from '../domain/contracts/application/church-notifications';
import type { NotificationKindHandler } from '../domain/contracts/application/notification-kind-registry';
import type { ISchedulingNotificationFacts } from '../domain/contracts/application/scheduling-notification-facts';
import type {
  AvailabilityEmailFactsInput,
  AvailabilityKindInput,
  EventChangedPathInput,
  ISchedulingNotificationKinds,
  SchedulingActionUrlInput,
  SchedulingNotificationKindsDependencies,
} from '../domain/contracts/application/scheduling-notification-kinds';
import {
  type AvailabilityDeliveryFacts,
  availabilityNotificationDataSchema,
  type CycleReadyToPrepareDeliveryFacts,
  cycleReadyToPrepareNotificationDataSchema,
  type EventCancelledDeliveryFacts,
  type EventChangedDeliveryFacts,
  eventCancelledNotificationDataSchema,
  eventChangedNotificationDataSchema,
  type NotificationRequestDataOf,
  notificationDeliveryFactsSchemas,
  notificationRequestDataSchemas,
  type SchedulePublishedDeliveryFacts,
  type ScheduleUpdatedDeliveryFacts,
  type SwapRequestAnsweredDeliveryFacts,
  type SwapRequestCoveredDeliveryFacts,
  type SwapRequestDeliveryFacts,
  type SwapRequestPlacedDeliveryFacts,
  schedulePublishedNotificationDataSchema,
  scheduleUpdatedNotificationDataSchema,
  swapRequestAnsweredNotificationDataSchema,
  swapRequestCoveredNotificationDataSchema,
  swapRequestNotificationDataSchema,
  swapRequestPlacedNotificationDataSchema,
} from '../domain/scheduling-notification-kinds';
import { webLink } from '../domain/services/notifications/web-link';
import {
  loadedWithQueuedIdentity,
  withQueuedIdentity,
} from './queued-church-identity';

/**
 * Scheduling's notification kinds (spec #1537): what each reads at delivery,
 * and its email and inbox wording. The drainer only looks them up.
 */
export class SchedulingNotificationKinds
  implements ISchedulingNotificationKinds
{
  private readonly schedulingFacts: ISchedulingNotificationFacts;
  private readonly webBaseUrl: string;

  constructor({
    schedulingFacts,
    webBaseUrl,
  }: SchedulingNotificationKindsDependencies) {
    this.schedulingFacts = schedulingFacts;
    this.webBaseUrl = webBaseUrl;
  }

  notificationKinds(): NotificationKindHandler<ChurchRecipient>[] {
    const cycleReadyToPrepare: NotificationKindHandler<
      ChurchRecipient,
      NotificationRequestDataOf<'cycle_ready_to_prepare'>,
      CycleReadyToPrepareDeliveryFacts
    > = {
      kind: 'cycle_ready_to_prepare',
      dataSchema: notificationRequestDataSchemas.cycle_ready_to_prepare,
      factsSchema: notificationDeliveryFactsSchemas.cycle_ready_to_prepare,
      loadFacts: async ({ to, data }) =>
        loadedWithQueuedIdentity({
          resolved: await this.schedulingFacts.cycleReadyToPrepare({
            churchId: to.churchId,
            data,
          }),
          data,
        }),
      email: ({ data, address }) => ({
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
      inbox: ({ data }) => ({
        kind: 'cycle_ready_to_prepare',
        data: cycleReadyToPrepareNotificationDataSchema.parse(data),
      }),
    };

    const schedulePublished: NotificationKindHandler<
      ChurchRecipient,
      NotificationRequestDataOf<'schedule_published'>,
      SchedulePublishedDeliveryFacts
    > = {
      kind: 'schedule_published',
      dataSchema: notificationRequestDataSchemas.schedule_published,
      factsSchema: notificationDeliveryFactsSchemas.schedule_published,
      loadFacts: async ({ data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({ path: '/app/my-schedule' }),
          },
          data,
        }),
      email: ({ data, address }) => ({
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
      inbox: ({ data }) => ({
        kind: 'schedule_published',
        data: schedulePublishedNotificationDataSchema.parse(data),
      }),
    };

    const scheduleUpdated: NotificationKindHandler<
      ChurchRecipient,
      NotificationRequestDataOf<'schedule_updated'>,
      ScheduleUpdatedDeliveryFacts
    > = {
      kind: 'schedule_updated',
      dataSchema: notificationRequestDataSchemas.schedule_updated,
      factsSchema: notificationDeliveryFactsSchemas.schedule_updated,
      loadFacts: async ({ data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({ path: '/app/my-schedule' }),
          },
          data,
        }),
      email: ({ data, address }) => ({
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
      inbox: ({ data }) => ({
        kind: 'schedule_updated',
        data: scheduleUpdatedNotificationDataSchema.parse(data),
      }),
    };

    const eventChanged: NotificationKindHandler<
      ChurchRecipient,
      NotificationRequestDataOf<'event_changed'>,
      EventChangedDeliveryFacts
    > = {
      kind: 'event_changed',
      dataSchema: notificationRequestDataSchemas.event_changed,
      factsSchema: notificationDeliveryFactsSchemas.event_changed,
      loadFacts: async ({ data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({ path: eventChangedPath({ data }) }),
          },
          data,
        }),
      email: ({ data, address }) => ({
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
      rewordInbox: ({ owner, notices }) =>
        this.schedulingFacts.wordedForHiddenChoice({
          churchId: owner.churchId,
          notices,
        }),
      inbox: ({ data }) => ({
        kind: 'event_changed',
        data: eventChangedNotificationDataSchema.parse(data),
      }),
    };

    const eventCancelled: NotificationKindHandler<
      ChurchRecipient,
      NotificationRequestDataOf<'event_cancelled'>,
      EventCancelledDeliveryFacts
    > = {
      kind: 'event_cancelled',
      dataSchema: notificationRequestDataSchemas.event_cancelled,
      factsSchema: notificationDeliveryFactsSchemas.event_cancelled,
      loadFacts: async ({ data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({ path: '/app/my-schedule' }),
          },
          data,
        }),
      email: ({ data, address }) => ({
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
      rewordInbox: ({ owner, notices }) =>
        this.schedulingFacts.wordedForHiddenChoice({
          churchId: owner.churchId,
          notices,
        }),
      inbox: ({ data }) => ({
        kind: 'event_cancelled',
        data: eventCancelledNotificationDataSchema.parse(data),
      }),
    };

    const swapRequest: NotificationKindHandler<
      ChurchRecipient,
      NotificationRequestDataOf<'swap_request'>,
      SwapRequestDeliveryFacts
    > = {
      kind: 'swap_request',
      dataSchema: notificationRequestDataSchemas.swap_request,
      factsSchema: notificationDeliveryFactsSchemas.swap_request,
      loadFacts: async ({ data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({
              path: `/app/schedules/${data.ministryId}/${data.cycleId}/assign?swapRequest=${data.swapRequestId}`,
            }),
          },
          data,
        }),
      email: ({ data, address }) => ({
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
      inbox: ({ data }) => ({
        kind: 'swap_request',
        data: swapRequestNotificationDataSchema.parse(data),
      }),
    };

    const swapRequestAnswered: NotificationKindHandler<
      ChurchRecipient,
      NotificationRequestDataOf<'swap_request_answered'>,
      SwapRequestAnsweredDeliveryFacts
    > = {
      kind: 'swap_request_answered',
      dataSchema: notificationRequestDataSchemas.swap_request_answered,
      factsSchema: notificationDeliveryFactsSchemas.swap_request_answered,
      loadFacts: async ({ data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({
              path: `/app/my-schedule/${data.assignmentId}`,
            }),
          },
          data,
        }),
      email: ({ data, address }) => ({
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
      inbox: ({ data }) => ({
        kind: 'swap_request_answered',
        data: swapRequestAnsweredNotificationDataSchema.parse(data),
      }),
    };

    const swapRequestCovered: NotificationKindHandler<
      ChurchRecipient,
      NotificationRequestDataOf<'swap_request_covered'>,
      SwapRequestCoveredDeliveryFacts
    > = {
      kind: 'swap_request_covered',
      dataSchema: notificationRequestDataSchemas.swap_request_covered,
      factsSchema: notificationDeliveryFactsSchemas.swap_request_covered,
      loadFacts: async ({ data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({ path: '/app/my-schedule' }),
          },
          data,
        }),
      email: ({ data, address }) => ({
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
      inbox: ({ data }) => ({
        kind: 'swap_request_covered',
        data: swapRequestCoveredNotificationDataSchema.parse(data),
      }),
    };

    const swapRequestPlaced: NotificationKindHandler<
      ChurchRecipient,
      NotificationRequestDataOf<'swap_request_placed'>,
      SwapRequestPlacedDeliveryFacts
    > = {
      kind: 'swap_request_placed',
      dataSchema: notificationRequestDataSchemas.swap_request_placed,
      factsSchema: notificationDeliveryFactsSchemas.swap_request_placed,
      loadFacts: async ({ data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({
              path: `/app/my-schedule/${data.assignmentId}`,
            }),
          },
          data,
        }),
      email: ({ data, address }) => ({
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
      inbox: ({ data }) => ({
        kind: 'swap_request_placed',
        data: swapRequestPlacedNotificationDataSchema.parse(data),
      }),
    };

    return [
      this.availabilityKind({
        kind: 'availability_opened',
        emailKind: 'availability.opened',
      }),
      this.availabilityKind({
        kind: 'availability_reminder',
        emailKind: 'availability.reminder',
      }),
      schedulePublished,
      scheduleUpdated,
      cycleReadyToPrepare,
      swapRequest,
      swapRequestAnswered,
      swapRequestCovered,
      swapRequestPlaced,
      eventChanged,
      eventCancelled,
    ] as NotificationKindHandler<ChurchRecipient>[];
  }

  /** Availability opened (the initial Ask) and its reminder share facts and wording. */
  private availabilityKind({
    kind,
    emailKind,
  }: AvailabilityKindInput): NotificationKindHandler<
    ChurchRecipient,
    NotificationRequestDataOf<'availability_opened'>,
    AvailabilityDeliveryFacts
  > {
    return {
      kind,
      dataSchema: notificationRequestDataSchemas[kind],
      factsSchema: notificationDeliveryFactsSchemas[kind],
      loadFacts: async ({ to, data }) =>
        loadedWithQueuedIdentity({
          resolved: await this.schedulingFacts.availability({
            churchId: to.churchId,
            userId: to.userId,
            data,
          }),
          data,
        }),
      email: ({ data, address }) => ({
        kind: emailKind,
        to: address.email,
        recipientFirstName: address.firstName,
        ...availabilityEmailFacts({ data }),
      }),
      inbox: ({ data }) => ({
        kind,
        data: availabilityNotificationDataSchema.parse(data),
      }),
    };
  }

  private actionUrl({ path }: SchedulingActionUrlInput): string {
    return webLink({ baseUrl: this.webBaseUrl, path });
  }
}

/** The single Ministry's Schedule, or the Cycle-preserving picker. */
function eventChangedPath({ data }: EventChangedPathInput): string {
  const { cycleId, ministries } = data;
  const [only, ...others] = ministries;
  return only && others.length === 0
    ? `/app/schedules/${only.id}/${cycleId}`
    : `/app/schedules?cycleId=${cycleId}&ministryIds=${ministries.map(({ id }) => id).join(',')}`;
}

/** The facts both availability emails render. */
function availabilityEmailFacts({ data }: AvailabilityEmailFactsInput) {
  return {
    churchName: data.churchName,
    churchLogoUrl: data.churchLogoUrl,
    churchAccent: data.churchAccent,
    ministryName: data.ministryName,
    cycleName: data.cycleName,
    cycleStartDate: data.cycleStartDate,
    cycleEndDate: data.cycleEndDate,
    actionUrl: data.actionUrl,
    shiftCount: data.shiftCount,
    answerBy: data.answerBy,
    deadlinePassed: data.deadlinePassed,
  };
}
