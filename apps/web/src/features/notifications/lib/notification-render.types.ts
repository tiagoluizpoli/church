import type { NotificationWords } from '@/shared/components/notification-catalog.types';

export interface RenderedNotification extends NotificationWords {
  /** The fixed verb for a kind that needs the person; never says it is done. */
  action?: string;
}
