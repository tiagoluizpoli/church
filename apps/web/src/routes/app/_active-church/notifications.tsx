import { createFileRoute } from '@tanstack/react-router';
import { useCallback } from 'react';
import { NotificationsPage } from '@/features/notifications/components/notifications-page';
import { parseNotificationSearch } from '@/features/notifications/lib/notification-filters';
import type { NotificationFilters } from '@/features/notifications/lib/notification-filters.types';

/** The filters live in the address, so going back from a target returns to the same list. */
export const Route = createFileRoute('/app/_active-church/notifications')({
  validateSearch: (search) => parseNotificationSearch(search),
  component: NotificationsRoute,
});

function NotificationsRoute() {
  // Only the known filters: the router keeps unknown keys in the search.
  const filters = Route.useSearch({
    select: (search) => parseNotificationSearch(search),
  });
  const navigate = Route.useNavigate();
  const onFiltersChange = useCallback(
    (next: NotificationFilters) => navigate({ search: next, replace: true }),
    [navigate],
  );
  return (
    <NotificationsPage filters={filters} onFiltersChange={onFiltersChange} />
  );
}
