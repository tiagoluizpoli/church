import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { AccountDeletedInput } from './use-account-deleted.types';
import { clearAvailabilityDrafts } from '@/shared/utils/availability-draft-storage';
import { clearMyScheduleCache } from '@/shared/utils/my-schedule-storage';
import { clearNotificationCache } from '@/shared/utils/notification-storage';
import { postSignedOut } from '@/shared/utils/sign-out-broadcast';

/**
 * After the account is deleted: the server already ended every session, so
 * this signs nobody out. It leaves for sign-in with a short confirmation and
 * clears what this browser kept: the saved schedule, the Notifications and
 * the deleted User's availability drafts, not other people's on this browser.
 */
export function useAccountDeleted() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return async ({ userId }: AccountDeletedInput) => {
    // Leave the signed-in pages first: clearing while they are mounted
    // refetches their queries without a session, toasting 401s.
    await navigate({ to: '/login', search: { notice: 'account-deleted' } });
    queryClient.clear();
    clearNotificationCache();
    clearMyScheduleCache();
    clearAvailabilityDrafts({ userId });
    postSignedOut();
  };
}
