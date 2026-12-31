import {
  compareCalendarDays,
  isCalendarDay,
  parseCalendarDay,
} from '@lunalabs/time';
import { createFileRoute } from '@tanstack/react-router';
import { NotificationsPage } from '@/features/core/notifications/components/notifications-page';
import type { NotificationFilters } from '@/features/core/notifications/lib/notification-filters.types';
import type { GetNotificationsCategory } from '@/infrastructure/api/churchAPI.schemas';

const CATEGORIES: readonly string[] = [
  'schedules',
  'availability',
  'swaps',
  'ministries',
  'events',
  'church',
  'billing',
] satisfies readonly GetNotificationsCategory[];
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function dayOf(value: unknown): string | undefined {
  return typeof value === 'string' && isCalendarDay({ value })
    ? value
    : undefined;
}

/**
 * The page's filters from its address: a malformed value is dropped, not an
 * error, and so is an Até before De, which the server would refuse.
 * Self-contained on purpose: this ships in the entry chunk, and a module
 * shared with the page's lazy chunk reshuffles the app's chunks into it.
 */
function parseNotificationSearch(
  search: Record<string, unknown>,
): NotificationFilters {
  const category = CATEGORIES.includes(search.category as string)
    ? (search.category as GetNotificationsCategory)
    : undefined;
  const ministryId =
    typeof search.ministryId === 'string' && UUID.test(search.ministryId)
      ? search.ministryId
      : undefined;
  const from = dayOf(search.from);
  const to = dayOf(search.to);
  const inOrder =
    !from ||
    !to ||
    compareCalendarDays({
      left: parseCalendarDay({ value: from }),
      right: parseCalendarDay({ value: to }),
    }) <= 0;
  // Every key, so a dropped value replaces the address's: the router keeps raw keys it isn't given.
  return {
    unread: search.unread === true ? true : undefined,
    category,
    ministryId,
    from,
    to: inOrder ? to : undefined,
  };
}

/** The filters live in the address, so going back from a target returns to the same list. */
export const Route = createFileRoute('/app/_active-church/notifications')({
  validateSearch: (search): NotificationFilters =>
    parseNotificationSearch(search),
  component: NotificationsPage,
});
