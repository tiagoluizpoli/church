import type { NotificationWords } from '@/shared/components/notification-catalog.types';

export interface RenderedNotification extends NotificationWords {
  /** The fixed verb for a kind that needs the person, while its request is open; never says it is done. */
  action?: string;
}
