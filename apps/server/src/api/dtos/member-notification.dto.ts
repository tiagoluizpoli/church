import { calendarDaySchema, fromDate, instantSchema } from '@lunalabs/time';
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
  NOTIFICATION_CATEGORY_OPTIONS,
  notificationCategoryOf,
  schedulePublishedNotificationDataSchema,
  scheduleUpdatedNotificationDataSchema,
  swapRequestAnsweredNotificationDataSchema,
  swapRequestCoveredNotificationDataSchema,
  swapRequestNotificationDataSchema,
  swapRequestPlacedNotificationDataSchema,
} from '../../domain/notification-kinds';
import { idSchema, ministryIdSchema, notificationIdSchema } from './id.dto';

/** The inbox group a kind is filed under, derived from it when read. */
const notificationCategorySchema = z.enum(NOTIFICATION_CATEGORY_OPTIONS);

/** One member Notification: typed kind/data, its category and Instants, never rendered text. */
export const memberNotificationResponseSchema = z.discriminatedUnion('kind', [
  z.object({
    id: idSchema,
    kind: z.literal('ministry_invitation'),
    category: notificationCategorySchema,
    data: ministryInvitationNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('availability_opened'),
    category: notificationCategorySchema,
    data: availabilityNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('availability_reminder'),
    category: notificationCategorySchema,
    data: availabilityNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('schedule_published'),
    category: notificationCategorySchema,
    data: schedulePublishedNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('schedule_updated'),
    category: notificationCategorySchema,
    data: scheduleUpdatedNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('cycle_ready_to_prepare'),
    category: notificationCategorySchema,
    data: cycleReadyToPrepareNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('event_changed'),
    category: notificationCategorySchema,
    data: eventChangedNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('event_cancelled'),
    category: notificationCategorySchema,
    data: eventCancelledNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('swap_request'),
    category: notificationCategorySchema,
    data: swapRequestNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('swap_request_answered'),
    category: notificationCategorySchema,
    data: swapRequestAnsweredNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('swap_request_covered'),
    category: notificationCategorySchema,
    data: swapRequestCoveredNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('swap_request_placed'),
    category: notificationCategorySchema,
    data: swapRequestPlacedNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('ministry_added'),
    category: notificationCategorySchema,
    data: ministryAddedNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('ministry_removed'),
    category: notificationCategorySchema,
    data: ministryRemovedNotificationDataSchema,
    createdAt: instantSchema,
    readAt: instantSchema.optional(),
  }),
  z.object({
    id: idSchema,
    kind: z.literal('ministry_leader_level_changed'),
    category: notificationCategorySchema,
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
  unread: z.stringbool().optional(),
  category: notificationCategorySchema.optional(),
  ministryId: ministryIdSchema.optional(),
  /** Church-local calendar days, inclusive. */
  from: calendarDaySchema.optional(),
  to: calendarDaySchema.optional(),
});

export const notificationMinistryOptionsResponseSchema = z.object({
  items: z.array(z.object({ id: idSchema, name: z.string() })),
});

export const memberNotificationParamsSchema = z.object({
  notificationId: notificationIdSchema,
});

export const markedResponseSchema = z.object({ marked: z.literal(true) });

function toResponse(n: Notification): MemberNotificationResponse {
  return {
    id: n.id as string,
    ...n.payload,
    category: notificationCategoryOf({ kind: n.payload.kind }),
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
