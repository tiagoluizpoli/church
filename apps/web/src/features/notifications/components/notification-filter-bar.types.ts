import type { NotificationFilters } from '@/features/notifications/lib/notification-filters.types';

export interface NotificationFilterBarProps {
  filters: NotificationFilters;
  onChange: (filters: NotificationFilters) => void;
}
