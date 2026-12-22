import {
  billingNotificationCategory,
  billingNotificationKinds,
} from '@/features/billing/lib/billing-notification-kinds';
import {
  coreChurchNotificationCategory,
  coreNotificationCategory,
  coreNotificationKinds,
} from '@/features/core/notifications/lib/core-notification-kinds';
import {
  schedulingNotificationCategories,
  schedulingNotificationKinds,
} from '@/features/scheduling/utils/scheduling-notification-kinds';
import type { NotificationCatalog } from '@/shared/components/notification-catalog.types';

const { schedules, availability, swaps, events } =
  schedulingNotificationCategories;

/** Every Module's notice words and links, handed down from the `/app` route. */
export const notificationCatalog: NotificationCatalog = {
  kinds: {
    ...coreNotificationKinds,
    ...schedulingNotificationKinds,
    ...billingNotificationKinds,
  },
  // Written out: the Tipo filter's order interleaves the Modules.
  categories: {
    schedules,
    availability,
    swaps,
    ministries: coreNotificationCategory,
    events,
    church: coreChurchNotificationCategory,
    billing: billingNotificationCategory,
  },
};
