import { schedulingNotificationKinds } from '@/features/scheduling/utils/scheduling-notification-kinds';
import type { NotificationCatalog } from '@/shared/components/notification-catalog.types';

/** Every Module's notice words and links, handed down from the `/app` route. */
export const notificationCatalog: NotificationCatalog = {
  kinds: { ...schedulingNotificationKinds },
};
