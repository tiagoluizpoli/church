import { m } from '@church/i18n/messages';
import { toast } from 'sonner';
import { notificationKindOf } from '@/features/notifications/lib/notification-kind';
import type { NotificationOfInput } from '@/features/notifications/lib/notification-kind.types';
import type {
  NotificationDestination,
  OpenNotificationInput,
} from '@/features/notifications/lib/notification-navigation.types';
import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';
import type { NotificationLink } from '@/shared/components/notification-catalog.types';

/**
 * Resolves a Notification to its destination from its kind and identifiers.
 * It never authorizes anything: the destination checks access itself. A kind
 * with no destination falls back to the Notifications page.
 */
export function resolveNotificationDestination({
  item,
  catalog,
}: NotificationOfInput): NotificationDestination {
  const kind = notificationKindOf({ item, catalog });
  if (kind) return { target: kind.destination(item), isFallback: false };
  // shortcut: a kind not yet in its Module resolves here; gone once all move (#1704).
  switch (item.kind) {
    case 'ministry_invitation':
      return {
        target: {
          to: '/app/invitations/ministry/$invitationId',
          params: { invitationId: item.data.ministryInvitationId },
        },
        isFallback: false,
      };
    case 'availability_opened':
    case 'availability_reminder': {
      const { checkId } = item.data;
      return {
        target: { to: '/app/availability/$checkId', params: { checkId } },
        isFallback: false,
      };
    }
    case 'schedule_updated':
    case 'event_cancelled':
    case 'swap_request_covered':
      return { target: { to: '/app/my-schedule' }, isFallback: false };
    case 'swap_request': {
      const { ministryId, cycleId, swapRequestId } = item.data;
      return {
        target: {
          to: '/app/schedules/$ministryId/$cycleId/assign',
          params: { ministryId, cycleId },
          // The same deep link the email carries.
          search: { swapRequest: swapRequestId },
        },
        isFallback: false,
      };
    }
    case 'event_changed':
    case 'cycle_ready_to_prepare': {
      const { cycleId, ministries } = item.data;
      const [only, ...others] = ministries;
      // One Ministry opens its Schedule; several open the Cycle-keeping picker.
      return {
        target:
          only && others.length === 0
            ? {
                to: '/app/schedules/$ministryId/$cycleId',
                params: { ministryId: only.id, cycleId },
              }
            : {
                to: '/app/schedules',
                search: {
                  cycleId,
                  ministryIds: ministries.map(({ id }) => id).join(','),
                },
              },
        isFallback: false,
      };
    }
    case 'swap_request_answered':
    case 'swap_request_placed':
      return {
        target: {
          to: '/app/my-schedule/$assignmentId',
          params: { assignmentId: item.data.assignmentId },
        },
        isFallback: false,
      };
    case 'ministry_added':
    case 'ministry_removed':
    case 'ministry_leader_level_changed':
      return { target: { to: '/app' }, isFallback: false };
    default:
      return { target: { to: '/app/notifications' }, isFallback: true };
  }
}

/**
 * The lines of a Notification that each open a place of their own: for
 * "added", one per open check and one per published Schedule. A row stored
 * before the lists existed has none.
 */
export function resolveNotificationLinks({
  item,
  catalog,
}: NotificationOfInput): NotificationLink[] {
  const kind = notificationKindOf({ item, catalog });
  return kind ? (kind.links?.(item) ?? []) : ministryAddedLinks(item);
}

/** "Added"'s own links; a row stored before the lists existed has none. */
export function ministryAddedLinks(
  item: GetNotifications200ItemsItem,
): NotificationLink[] {
  if (item.kind !== 'ministry_added') return [];
  const { ministryId, openChecks = [], publishedSchedules = [] } = item.data;
  return [
    ...openChecks.map(({ cycleName, checkId }) => ({
      label: m.notification_ministry_added_open_check({ cycleName }),
      target: {
        to: '/app/availability/$checkId' as const,
        params: { checkId },
      },
    })),
    ...publishedSchedules.map(({ cycleName, cycleId }) => ({
      label: m.notification_ministry_added_published_schedule({ cycleName }),
      target: {
        to: '/app/my-schedule/$ministryId/$cycleId' as const,
        params: { ministryId, cycleId },
      },
    })),
  ];
}

/**
 * Opens a Notification from a list (bell, Home, the Notifications page): marks
 * it read if unread, then goes to its destination, or says why it could not.
 */
export function openNotification({
  item,
  catalog,
  markRead,
  navigate,
}: OpenNotificationInput): void {
  if (item.readAt == null) markRead(item.id);
  const { target, isFallback } = resolveNotificationDestination({
    item,
    catalog,
  });
  navigate(target);
  if (isFallback) toast.info(m.notification_open_unavailable());
}
