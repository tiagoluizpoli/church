import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';
import type { NotificationCatalog } from '@/shared/components/notification-catalog.types';

export interface NotificationOfInput {
  item: GetNotifications200ItemsItem;
  catalog: NotificationCatalog;
}
