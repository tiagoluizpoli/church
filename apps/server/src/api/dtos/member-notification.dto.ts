import { fromDate, instantSchema } from '@church/time';
import { z } from 'zod';
import type { MemberNotificationPage } from '../../domain/contracts/application/notification-manager';
import type { Notification } from '../../domain/entities/notification';
import { decodeNotificationCursor } from '../../domain/notification-cursor';
import {
  availabilityNotificationDataSchema,
  cycleReadyToPrepareNotificationDataSchema,
  eventCancelledNotificationDataSchema,
  eventChangedNotificationDataSchema,
  ministryAddedNotificationDataSchema,
  ministryInvitationNotificationDataSchema,
  ministryLeaderLevelChangedNotificationDataSchema,
  ministryRemovedNotificationDataSchema,
  schedulePublishedNotificationDataSchema,
  scheduleUpdatedNotificationDataSchema,
  swapRequestAnsweredNotificationDataSchema,
  swapRequestCoveredNotificationDataSchema,
  swapRequestNotificationDataSchema,
  swapRequestPlacedNotificationDataSchema,
} from '../../domain/notification-kinds';
import { idSchema, notificationIdSchema } from './id.dto';

/** One member Notification: typed kind/data and Instants, never rendered text. */
export const memberNotificationResponseSchema = z.discriminatedUnion('kind', [
  z.object({
    id: idSchema,
    kind: z.literal('ministry_invitation'),
    data: ministryInvitationNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('availability_opened'),
    data: availabilityNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('availability_reminder'),
    data: availabilityNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('schedule_published'),
    data: schedulePublishedNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('schedule_updated'),
    data: scheduleUpdatedNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('cycle_ready_to_prepare'),
    data: cycleReadyToPrepareNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('event_changed'),
    data: eventChangedNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('event_cancelled'),
    data: eventCancelledNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('swap_request'),
    data: swapRequestNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('swap_request_answered'),
    data: swapRequestAnsweredNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('swap_request_covered'),
    data: swapRequestCoveredNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('swap_request_placed'),
    data: swapRequestPlacedNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('ministry_added'),
    data: ministryAddedNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('ministry_removed'),
    data: ministryRemovedNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('ministry_leader_level_changed'),
    data: ministryLeaderLevelChangedNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
]);
export type MemberNotificationResponse = z.infer<
  typeof memberNotificationResponseSchema
>;

export const memberNotificationListResponseSchema = z.object({
  items: z.array(memberNotificationResponseSchema),
  nextCursor: z.string().optional(),
  unreadCount: z.number().int().nonnegative(),
});

export const memberNotificationsQuerystringSchema = z.object({
  cursor: z
    .string()
    .refine((cursor) => decodeNotificationCursor({ cursor }) !== undefined, {
      message: 'Invalid cursor',
    })
    .optional(),
});

export const memberNotificationParamsSchema = z.object({
  notificationId: notificationIdSchema,
});

export const markedResponseSchema = z.object({ marked: z.literal(true) });

function toResponse(n: Notification): MemberNotificationResponse {
  return {
    id: n.id as string,
    ...n.payload,
    createdAt: fromDate({ date: n.createdAt }),
    readAt: n.readAt,
  };
}

export const memberNotificationMapper = {
  toResponse,
  listToResponse(page: MemberNotificationPage) {
    return {
      items: page.items.map(toResponse),
      nextCursor: page.nextCursor,
      unreadCount: page.unreadCount,
    };
  },
};
