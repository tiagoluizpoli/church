import { m } from '@church/i18n/messages';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openNotification as openIn } from '@/features/core/notifications/lib/notification-navigation';
import type { OpenNotificationInput } from '@/features/core/notifications/lib/notification-navigation.types';
import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';
import { notificationCatalog as catalog } from '@/routes/app/-notification-catalog';
import type { NotificationNavigationTarget } from '@/shared/components/notification-catalog.types';
import { callerCapabilitiesState } from '@/tests/setup/caller-capabilities';

// The catalog the `/app` route hands down.
const openNotification = (
  input: Omit<OpenNotificationInput, 'catalog' | 'access'>,
) => openIn({ ...input, catalog, access });

const { access } = callerCapabilitiesState();

vi.mock('sonner', () => ({ toast: { info: vi.fn() } }));

const NOTIFICATION_ID = '11111111-1111-4111-8111-111111111111';
const MINISTRY_A = '22222222-2222-4222-8222-222222222222';
const MINISTRY_B = '33333333-3333-4333-8333-333333333333';
const CYCLE_ID = '44444444-4444-4444-8444-444444444444';
const CHECK_ID = '55555555-5555-4555-8555-555555555555';
const ASSIGNMENT_ID = '66666666-6666-4666-8666-666666666666';
const INVITATION_ID = '77777777-7777-4777-8777-777777777777';
const SWAP_REQUEST_ID = '88888888-8888-4888-8888-888888888888';

const ONE_MINISTRY = [{ id: MINISTRY_A, name: 'Louvor' }];
const TWO_MINISTRIES = [...ONE_MINISTRY, { id: MINISTRY_B, name: 'Kids' }];
const MY_SCHEDULE: NotificationNavigationTarget = { to: '/app/my-schedule' };
const HOME: NotificationNavigationTarget = { to: '/app' };
const ASSIGNMENT: NotificationNavigationTarget = {
  to: '/app/my-schedule/$assignmentId',
  params: { assignmentId: ASSIGNMENT_ID },
};
const SCHEDULE: NotificationNavigationTarget = {
  to: '/app/schedules/$ministryId/$cycleId',
  params: { ministryId: MINISTRY_A, cycleId: CYCLE_ID },
};
const PICKER: NotificationNavigationTarget = {
  to: '/app/schedules',
  search: { cycleId: CYCLE_ID, ministryIds: `${MINISTRY_A},${MINISTRY_B}` },
};

function notification(
  kind: string,
  data: Record<string, unknown>,
  readAt?: string,
): GetNotifications200ItemsItem {
  // Only kind and the identifiers a target needs matter to opening.
  return {
    id: NOTIFICATION_ID,
    kind,
    data,
    createdAt: '2026-12-01T12:00:00.000Z',
    readAt,
  } as GetNotifications200ItemsItem;
}

interface TargetCase {
  name: string;
  item: GetNotifications200ItemsItem;
  target: NotificationNavigationTarget;
}

const targets: TargetCase[] = [
  {
    name: 'schedule published opens Minha escala',
    item: notification('schedule_published', { ministryId: MINISTRY_A }),
    target: MY_SCHEDULE,
  },
  {
    name: 'schedule updated opens Minha escala',
    item: notification('schedule_updated', { ministryId: MINISTRY_A }),
    target: MY_SCHEDULE,
  },
  {
    name: 'covered requester opens Minha escala',
    item: notification('swap_request_covered', {}),
    target: MY_SCHEDULE,
  },
  {
    name: 'placed by a cover opens that Assignment',
    item: notification('swap_request_placed', { assignmentId: ASSIGNMENT_ID }),
    target: ASSIGNMENT,
  },
  {
    name: 'Cycle ready for one Ministry opens its Schedule',
    item: notification('cycle_ready_to_prepare', {
      cycleId: CYCLE_ID,
      ministries: ONE_MINISTRY,
    }),
    target: SCHEDULE,
  },
  {
    name: 'Cycle ready for several Ministries opens the picker',
    item: notification('cycle_ready_to_prepare', {
      cycleId: CYCLE_ID,
      ministries: TWO_MINISTRIES,
    }),
    target: PICKER,
  },
  {
    name: 'availability opened opens its AvailabilityCheck',
    item: notification('availability_opened', { checkId: CHECK_ID }),
    target: {
      to: '/app/availability/$checkId',
      params: { checkId: CHECK_ID },
    },
  },
  {
    name: 'availability reminder opens its AvailabilityCheck',
    item: notification('availability_reminder', { checkId: CHECK_ID }),
    target: {
      to: '/app/availability/$checkId',
      params: { checkId: CHECK_ID },
    },
  },
  {
    name: 'Swap request alert opens the board with its panel',
    item: notification('swap_request', {
      ministryId: MINISTRY_A,
      cycleId: CYCLE_ID,
      swapRequestId: SWAP_REQUEST_ID,
    }),
    target: {
      to: '/app/schedules/$ministryId/$cycleId/assign',
      params: { ministryId: MINISTRY_A, cycleId: CYCLE_ID },
      search: { swapRequest: SWAP_REQUEST_ID },
    },
  },
  {
    name: 'swap request answered opens that Assignment',
    item: notification('swap_request_answered', {
      assignmentId: ASSIGNMENT_ID,
    }),
    target: ASSIGNMENT,
  },
  {
    name: 'Ministry Invitation opens the invitation page',
    item: notification('ministry_invitation', {
      ministryInvitationId: INVITATION_ID,
    }),
    target: {
      to: '/app/invitations/ministry/$invitationId',
      params: { invitationId: INVITATION_ID },
    },
  },
  {
    name: 'added to a Ministry opens Início',
    item: notification('ministry_added', { ministryId: MINISTRY_A }),
    target: HOME,
  },
  {
    name: 'removed from a Ministry opens Início',
    item: notification('ministry_removed', { ministryId: MINISTRY_A }),
    target: HOME,
  },
  {
    name: 'made a leader opens that Ministry',
    item: notification('ministry_leader_level_changed', {
      ministryId: MINISTRY_A,
      ministryAccessLevel: 'leader',
    }),
    target: {
      to: '/app/ministries/$ministryId',
      params: { ministryId: MINISTRY_A },
    },
  },
  {
    name: 'leadership taken away opens Início',
    item: notification('ministry_leader_level_changed', {
      ministryId: MINISTRY_A,
      ministryAccessLevel: 'volunteer',
    }),
    target: HOME,
  },
  {
    name: 'a Module turned off for late bills opens Faturamento for who pays',
    item: notification('module_turned_off', {
      reason: 'automatic',
      audience: 'billing',
    }),
    target: { to: '/app/billing' },
  },
  {
    name: 'Event changed for one Ministry opens its Schedule',
    item: notification('event_changed', {
      cycleId: CYCLE_ID,
      ministries: ONE_MINISTRY,
    }),
    target: SCHEDULE,
  },
  {
    name: 'Event changed for several Ministries opens the picker',
    item: notification('event_changed', {
      cycleId: CYCLE_ID,
      ministries: TWO_MINISTRIES,
    }),
    target: PICKER,
  },
  {
    name: 'Event cancelled opens Minha escala',
    item: notification('event_cancelled', {}),
    target: MY_SCHEDULE,
  },
];

describe('opening a Notification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(targets)('$name, marking it read', ({ item, target }) => {
    const markRead = vi.fn();
    const navigate = vi.fn();

    openNotification({ item, markRead, navigate });

    expect(markRead).toHaveBeenCalledWith(NOTIFICATION_ID);
    expect(navigate).toHaveBeenCalledWith(target);
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('opens an already read Notification without marking it again', () => {
    const markRead = vi.fn();
    const navigate = vi.fn();
    const item = notification('event_cancelled', {}, '2026-12-02T12:00:00Z');

    openNotification({ item, markRead, navigate });

    expect(markRead).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(MY_SCHEDULE);
  });

  it('opens the Notifications page and says why for a kind this build does not know', () => {
    const markRead = vi.fn();
    const navigate = vi.fn();

    openNotification({
      item: notification('future_kind', {}),
      markRead,
      navigate,
    });

    expect(markRead).toHaveBeenCalledWith(NOTIFICATION_ID);
    expect(navigate).toHaveBeenCalledWith({ to: '/app/notifications' });
    expect(toast.info).toHaveBeenCalledWith(m.notification_open_unavailable());
  });
});
