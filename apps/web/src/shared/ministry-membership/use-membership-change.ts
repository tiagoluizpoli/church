import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import { toast } from 'sonner';
import { useAccessReads } from '@/shared/components/access-reads';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { CALLER_CAPABILITIES_QUERY_KEY } from '@/shared/hooks/use-caller-capabilities';
import { resetAfterSelfDemotion } from '@/shared/ministry-membership/authority-refresh';
import type {
  CloseIfStaleInput,
  MembershipRefusal,
  RefusalBody,
  UseMembershipChangeInput,
} from '@/shared/ministry-membership/use-membership-change.types';
import {
  peopleDetailQueryKey,
  peopleQueryKey,
} from '@/shared/people/people-query-keys';
import { ministryMembersRootQueryKey } from '@/shared/queries/ministry-members-queries';

/** The refusal code and any blockers of a failed Ministry Membership change. */
export function readMembershipRefusal(error: unknown): MembershipRefusal {
  const body = isAxiosError<RefusalBody>(error)
    ? error.response?.data
    : undefined;
  return { code: body?.error ?? '', assignments: body?.assignments };
}

/** Refusals meaning the shown card was stale; the dialog closes and the member refreshes. */
const STALE: Record<string, () => string> = {
  MINISTRY_MEMBERSHIP_INACTIVE: () => m.error_ministry_membership_inactive(),
  CHURCH_OWNER_ROLE_FIXED: () => m.error_church_owner_role_fixed(),
  OWNERSHIP_TRANSFER_PENDING: () => m.error_ownership_transfer_pending(),
  OWNERSHIP_TRANSFER_NOT_PENDING: () =>
    m.error_ownership_transfer_not_pending(),
  FORBIDDEN: () => m.error_forbidden(),
  NOT_FOUND: () => m.people_detail_not_found(),
};

/** Cache refresh and stale-refusal handling shared by the Ministry Membership dialogs. */
export function useMembershipChange({ memberId }: UseMembershipChangeInput) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const churchId = useCallerCapabilitiesScope()?.churchId;
  const accessReads = useAccessReads();

  /**
   * The member, every Ministry's member list, the caller's capabilities, and the Modules' reads that
   * follow access. False when the member's detail can't be read any more.
   */
  const refresh = async () => {
    const readers = [
      peopleQueryKey({ churchId }),
      ministryMembersRootQueryKey({ churchId }),
      CALLER_CAPABILITIES_QUERY_KEY,
      ...accessReads,
    ];
    await Promise.all(
      readers.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
    const detailKey = peopleDetailQueryKey({ churchId, memberId });
    return queryClient.getQueryState(detailKey)?.status !== 'error';
  };

  /** The caller's own reach shrank: privileged caches drop before anything renders on them. */
  const afterSelfReduction = async () => {
    const { detailReadable } = await resetAfterSelfDemotion({
      queryClient,
      churchId,
      memberId,
      accessReads,
    });
    if (!detailReadable) await navigate({ to: '/app' });
  };

  /** Toasts, closes and refreshes on a stale-card refusal; false for any other code. */
  const closeIfStale = async ({ code, close }: CloseIfStaleInput) => {
    const message = STALE[code]?.();
    if (!message) return false;
    toast.error(message);
    close();
    await refresh();
    return true;
  };

  return { refresh, afterSelfReduction, closeIfStale };
}
