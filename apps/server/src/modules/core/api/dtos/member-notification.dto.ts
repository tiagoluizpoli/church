import { decodeNotificationCursor } from '@lunalabs/notifications';
import { calendarDaySchema, fromDate, instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import type { MemberNotificationPage } from '../../domain/contracts/application/notification-manager';
import type { Notification } from '../../domain/entities/notification';
import type { InboxKinds } from '../../domain/notification-kinds';
import { idSchema, ministryIdSchema, notificationIdSchema } from './id.dto';

export interface MemberNotificationSchemasInput {
  /** Every Module's inbox kinds and categories, in the API's order. */
  inboxKinds: InboxKinds;
}

/**
 * The inbox's response and filter schemas, built from every Module's kinds in
 * the order the composition root writes out.
 */
export function memberNotificationSchemas({
  inboxKinds,
}: MemberNotificationSchemasInput) {
  const { dataSchemas, categories, categoryOf } = inboxKinds;
  /** The inbox group a kind is filed under, derived from it when read. */
  const notificationCategorySchema = z.enum(categories);
  const [first, ...rest] = Object.entries(dataSchemas).map(([kind, data]) =>
    z.object({
      id: idSchema,
      kind: z.literal(kind),
      category: notificationCategorySchema,
      data,
      createdAt: instantSchema,
      readAt: instantSchema.optional(),
    }),
  );
  if (!first) throw new Error('No inbox kinds to publish');
  /** One member Notification: typed kind/data, its category and Instants, never rendered text. */
  const memberNotificationResponseSchema = z.discriminatedUnion('kind', [
    first,
    ...rest,
  ]);
  type MemberNotificationResponse = z.infer<
    typeof memberNotificationResponseSchema
  >;

  /** Whether what the notice asks of its reader is still open, as the list is read. */
  const needsAction = z.boolean();
  const memberNotificationListResponseSchema = z.object({
    items: z.array(
      z.discriminatedUnion('kind', [
        first.extend({ needsAction }),
        ...rest.map((schema) => schema.extend({ needsAction })),
      ]),
    ),
    nextCursor: z.string().optional(),
    unreadCount: z.number().int().nonnegative(),
  });

  const memberNotificationsQuerystringSchema = z.object({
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

  function toResponse(n: Notification): MemberNotificationResponse {
    return {
      id: n.id as string,
      ...n.payload,
      category: categoryOf({ kind: n.payload.kind }),
      createdAt: fromDate({ date: n.createdAt }),
      readAt: n.readAt,
    };
  }

  return {
    memberNotificationResponseSchema,
    memberNotificationListResponseSchema,
    memberNotificationsQuerystringSchema,
    memberNotificationMapper: {
      toResponse,
      listToResponse(page: MemberNotificationPage) {
        return {
          items: page.items.map((n) => ({
            ...toResponse(n),
            needsAction: page.needingAction.has(n.id),
          })),
          nextCursor: page.nextCursor,
          unreadCount: page.unreadCount,
        };
      },
    },
  };
}

/** The inbox schemas the composition root builds once for every controller that returns notices. */
export type MemberNotificationSchemas = ReturnType<
  typeof memberNotificationSchemas
>;

export const notificationMinistryOptionsResponseSchema = z.object({
  items: z.array(z.object({ id: idSchema, name: z.string() })),
});

export const memberNotificationParamsSchema = z.object({
  notificationId: notificationIdSchema,
});

export const markedResponseSchema = z.object({ marked: z.literal(true) });
