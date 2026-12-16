import type { GetNotificationsCategory } from '@/infrastructure/api/churchAPI.schemas';

/** The Notifications page's filters, as its address holds them; an absent key filters nothing. */
export interface NotificationFilters {
  unread?: true;
  category?: GetNotificationsCategory;
  ministryId?: string;
  /** Inclusive Church-local days, `yyyy-MM-dd`; `from` is never after `to`. */
  from?: string;
  to?: string;
}
