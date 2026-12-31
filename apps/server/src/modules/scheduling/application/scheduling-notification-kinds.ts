import type { ISchedulingNotificationFacts } from '../domain/contracts/application/scheduling-notification-facts';
import type {
  AvailabilityEmailFactsInput,
  AvailabilityKindInput,
  EventChangedPathInput,
  ISchedulingNotificationKinds,
  SchedulingActionUrlInput,
  SchedulingNotificationKindsDependencies,
} from '../domain/contracts/application/scheduling-notification-kinds';
import { SCHEDULING_MODULE } from '../domain/scheduling-module';
import {
  type AvailabilityDeliveryFacts,
  availabilityNotificationDataSchema,
  type CycleReadyToPrepareDeliveryFacts,
  cycleReadyToPrepareNotificationDataSchema,
  type EventCancelledDeliveryFacts,
  type EventChangedDeliveryFacts,
  eventCancelledNotificationDataSchema,
  eventChangedNotificationDataSchema,
  KINDS_DROPPED_WHILE_LOCKED,
  type SchedulePublishedDeliveryFacts,
  type ScheduleUpdatedDeliveryFacts,
  type SchedulingNotificationRequestDataOf,
  type SwapRequestAnsweredDeliveryFacts,
  type SwapRequestCoveredDeliveryFacts,
  type SwapRequestDeliveryFacts,
  type SwapRequestPlacedDeliveryFacts,
  schedulePublishedNotificationDataSchema,
  scheduleUpdatedNotificationDataSchema,
  schedulingNotificationDeliveryFactsSchemas,
  schedulingNotificationRequestDataSchemas,
  swapRequestAnsweredNotificationDataSchema,
  swapRequestCoveredNotificationDataSchema,
  swapRequestNotificationDataSchema,
  swapRequestPlacedNotificationDataSchema,
} from '../domain/scheduling-notification-kinds';
import {
  loadedWithQueuedIdentity,
  withQueuedIdentity,
} from '@/modules/core/application/queued-church-identity';
import type { ChurchRecipient } from '@/modules/core/domain/contracts/application/church-notifications';
import type { NotificationKindHandler } from '@/modules/core/domain/contracts/application/notification-kind-registry';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import { isModuleOn } from '@/modules/core/domain/module-state';
import { webLink } from '@/modules/core/domain/services/notifications/web-link';

/**
 * Scheduling's notification kinds (spec #1537): what each reads at delivery,
 * and its email and inbox wording. The drainer only looks them up.
 */
export class SchedulingNotificationKinds
  implements ISchedulingNotificationKinds
{
  private readonly churchModuleRepository: ChurchModuleRepository;
  private readonly schedulingFacts: ISchedulingNotificationFacts;
  private readonly webBaseUrl: string;

  constructor({
    churchModuleRepository,
    schedulingFacts,
    webBaseUrl,
  }: SchedulingNotificationKindsDependencies) {
    this.churchModuleRepository = churchModuleRepository;
    this.schedulingFacts = schedulingFacts;
    this.webBaseUrl = webBaseUrl;
  }

  /**
   * Every kind, each answering "is this still wanted?" with the state the
   * message's own Church has at that attempt. Added here, over them all, so no
   * kind can be written without it. Locked, the kinds dropped then are not.
   */
  notificationKinds(): NotificationKindHandler<ChurchRecipient>[] {
    return this.handlers().map((handler) => ({
      ...handler,
      isStillWanted: async ({ to }) => {
        if (KINDS_DROPPED_WHILE_LOCKED.has(handler.kind)) {
          const modules = await this.churchModuleRepository.list({
            churchId: to.churchId,
          });
          return modules.some(
            ({ module, isOn, lockedSince }) =>
              module === SCHEDULING_MODULE && isOn && lockedSince === null,
          );
        }
        const modulesOn = await this.churchModuleRepository.listOn({
          churchId: to.churchId,
        });
        return isModuleOn({ module: SCHEDULING_MODULE, modulesOn });
      },
    }));
  }

  private handlers(): NotificationKindHandler<ChurchRecipient>[] {
    const cycleReadyToPrepare: NotificationKindHandler<
      ChurchRecipient,
      SchedulingNotificationRequestDataOf<'cycle_ready_to_prepare'>,
      CycleReadyToPrepareDeliveryFacts
    > = {
      kind: 'cycle_ready_to_prepare',
      dataSchema:
        schedulingNotificationRequestDataSchemas.cycle_ready_to_prepare,
      factsSchema:
        schedulingNotificationDeliveryFactsSchemas.cycle_ready_to_prepare,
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
      needsAction: ({ owner, notices }) =>
        this.schedulingFacts.cycleUnprepared({
          churchId: owner.churchId,
          userId: owner.userId,
          notices,
        }),
    };

    const schedulePublished: NotificationKindHandler<
      ChurchRecipient,
      SchedulingNotificationRequestDataOf<'schedule_published'>,
      SchedulePublishedDeliveryFacts
    > = {
      kind: 'schedule_published',
      dataSchema: schedulingNotificationRequestDataSchemas.schedule_published,
      factsSchema:
        schedulingNotificationDeliveryFactsSchemas.schedule_published,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({
              path: '/app/my-schedule',
              churchId: to.churchId,
            }),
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
      SchedulingNotificationRequestDataOf<'schedule_updated'>,
      ScheduleUpdatedDeliveryFacts
    > = {
      kind: 'schedule_updated',
      dataSchema: schedulingNotificationRequestDataSchemas.schedule_updated,
      factsSchema: schedulingNotificationDeliveryFactsSchemas.schedule_updated,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({
              path: '/app/my-schedule',
              churchId: to.churchId,
            }),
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
      SchedulingNotificationRequestDataOf<'event_changed'>,
      EventChangedDeliveryFacts
    > = {
      kind: 'event_changed',
      dataSchema: schedulingNotificationRequestDataSchemas.event_changed,
      factsSchema: schedulingNotificationDeliveryFactsSchemas.event_changed,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({
              path: eventChangedPath({ data }),
              churchId: to.churchId,
            }),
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
      SchedulingNotificationRequestDataOf<'event_cancelled'>,
      EventCancelledDeliveryFacts
    > = {
      kind: 'event_cancelled',
      dataSchema: schedulingNotificationRequestDataSchemas.event_cancelled,
      factsSchema: schedulingNotificationDeliveryFactsSchemas.event_cancelled,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({
              path: '/app/my-schedule',
              churchId: to.churchId,
            }),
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
      SchedulingNotificationRequestDataOf<'swap_request'>,
      SwapRequestDeliveryFacts
    > = {
      kind: 'swap_request',
      dataSchema: schedulingNotificationRequestDataSchemas.swap_request,
      factsSchema: schedulingNotificationDeliveryFactsSchemas.swap_request,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({
              path: `/app/schedules/${data.ministryId}/${data.cycleId}/assign?swapRequest=${data.swapRequestId}`,
              churchId: to.churchId,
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
      needsAction: ({ owner, notices }) =>
        this.schedulingFacts.swapRequestOpen({
          churchId: owner.churchId,
          userId: owner.userId,
          notices,
        }),
    };

    const swapRequestAnswered: NotificationKindHandler<
      ChurchRecipient,
      SchedulingNotificationRequestDataOf<'swap_request_answered'>,
      SwapRequestAnsweredDeliveryFacts
    > = {
      kind: 'swap_request_answered',
      dataSchema:
        schedulingNotificationRequestDataSchemas.swap_request_answered,
      factsSchema:
        schedulingNotificationDeliveryFactsSchemas.swap_request_answered,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({
              path: `/app/my-schedule/${data.assignmentId}`,
              churchId: to.churchId,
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
      SchedulingNotificationRequestDataOf<'swap_request_covered'>,
      SwapRequestCoveredDeliveryFacts
    > = {
      kind: 'swap_request_covered',
      dataSchema: schedulingNotificationRequestDataSchemas.swap_request_covered,
      factsSchema:
        schedulingNotificationDeliveryFactsSchemas.swap_request_covered,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({
              path: '/app/my-schedule',
              churchId: to.churchId,
            }),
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
      SchedulingNotificationRequestDataOf<'swap_request_placed'>,
      SwapRequestPlacedDeliveryFacts
    > = {
      kind: 'swap_request_placed',
      dataSchema: schedulingNotificationRequestDataSchemas.swap_request_placed,
      factsSchema:
        schedulingNotificationDeliveryFactsSchemas.swap_request_placed,
      loadFacts: async ({ to, data }) =>
        withQueuedIdentity({
          resolved: {
            ...data,
            actionUrl: this.actionUrl({
              path: `/app/my-schedule/${data.assignmentId}`,
              churchId: to.churchId,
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
    SchedulingNotificationRequestDataOf<'availability_opened'>,
    AvailabilityDeliveryFacts
  > {
    return {
      kind,
      dataSchema: schedulingNotificationRequestDataSchemas[kind],
      factsSchema: schedulingNotificationDeliveryFactsSchemas[kind],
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
      needsAction: ({ owner, notices }) =>
        this.schedulingFacts.availabilityUnanswered({
          churchId: owner.churchId,
          userId: owner.userId,
          notices,
        }),
    };
  }

  private actionUrl({ path, churchId }: SchedulingActionUrlInput): string {
    return webLink({ baseUrl: this.webBaseUrl, path, churchId });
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
