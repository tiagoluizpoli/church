import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';

export interface ShownNotification {
  item: GetNotifications200ItemsItem;
  /** No longer unread: it stays, dimmed, until the surface closes. */
  read: boolean;
}

export interface UseShownNotificationsInput {
  /** The live unread rows, newest first. */
  items: GetNotifications200ItemsItem[];
  /** While true the shown rows only grow; false forgets them. */
  active: boolean;
}
