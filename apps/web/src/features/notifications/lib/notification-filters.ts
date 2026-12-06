import { calendarDaySchema, compareCalendarDays } from '@church/time';
import { z } from 'zod';
import type { NotificationFilters } from '@/features/notifications/lib/notification-filters.types';
import {
  GetNotificationsCategory,
  type GetNotificationsParams,
} from '@/infrastructure/api/churchAPI.schemas';

/** The five categories in the order the Tipo filter offers them. */
export const NOTIFICATION_CATEGORIES = Object.values(GetNotificationsCategory);

const notificationSearchSchema = z.object({
  unread: z.literal(true).optional().catch(undefined),
  category: z.enum(NOTIFICATION_CATEGORIES).optional().catch(undefined),
  ministryId: z.string().uuid().optional().catch(undefined),
  from: calendarDaySchema.optional().catch(undefined),
  to: calendarDaySchema.optional().catch(undefined),
});

/**
 * The page's filters from its address: a malformed value is dropped, not an
 * error, and so is an Até before De, which the server would refuse.
 */
export function parseNotificationSearch(
  search: Record<string, unknown>,
): NotificationFilters {
  const { unread, category, ministryId, from, to } =
    notificationSearchSchema.parse(search);
  const inOrder =
    !from || !to || compareCalendarDays({ left: from, right: to }) <= 0;
  return {
    ...(unread && { unread }),
    ...(category && { category }),
    ...(ministryId && { ministryId }),
    ...(from && { from }),
    ...(to && inOrder && { to }),
  };
}

/** The list endpoint's query params for these filters; nothing when none is set. */
export function notificationFilterParams(
  filters: NotificationFilters,
): Omit<GetNotificationsParams, 'cursor' | 'limit'> {
  const { unread, ...rest } = filters;
  return { ...rest, ...(unread && { unread: 'true' }) };
}

export function isNotificationFiltered(filters: NotificationFilters): boolean {
  return Object.keys(filters).length > 0;
}

/** Filters behind the phone's "Filtros" button: Tipo, Ministério and Período (one, however many ends). */
export function drawerFilterCount({
  category,
  ministryId,
  from,
  to,
}: NotificationFilters): number {
  return [category, ministryId, from ?? to].filter(Boolean).length;
}
