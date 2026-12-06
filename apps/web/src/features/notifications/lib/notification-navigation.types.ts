import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';

export type NotificationNavigationTarget =
  | { to: '/app/notifications' }
  | { to: '/app' }
  | { to: '/app/my-schedule' }
  | { to: '/app/my-schedule/$assignmentId'; params: { assignmentId: string } }
  | {
      to: '/app/my-schedule/$ministryId/$cycleId';
      params: { ministryId: string; cycleId: string };
    }
  | { to: '/app/availability' }
  | { to: '/app/availability/$checkId'; params: { checkId: string } }
  | {
      to: '/app/invitations/ministry/$invitationId';
      params: { invitationId: string };
    }
  | {
      to: '/app/schedules/$ministryId/$cycleId';
      params: { ministryId: string; cycleId: string };
    }
  | {
      to: '/app/schedules/$ministryId/$cycleId/assign';
      params: { ministryId: string; cycleId: string };
      search: { swapRequest: string };
    }
  | {
      to: '/app/schedules';
      search: { cycleId: string; ministryIds: string };
    };

export interface NotificationDestination {
  target: NotificationNavigationTarget;
  /** The notification had no destination this build can resolve. */
  isFallback: boolean;
}

/** One line of a Notification that opens a place of its own. */
export interface NotificationLink {
  label: string;
  target: NotificationNavigationTarget;
}

export interface OpenNotificationInput {
  item: GetNotifications200ItemsItem;
  markRead: (notificationId: string) => void;
  navigate: (target: NotificationNavigationTarget) => void;
}
