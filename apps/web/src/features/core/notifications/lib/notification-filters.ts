import type { NotificationFilters } from '@/features/core/notifications/lib/notification-filters.types';
import type { GetNotificationsParams } from '@/infrastructure/api/churchAPI.schemas';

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
