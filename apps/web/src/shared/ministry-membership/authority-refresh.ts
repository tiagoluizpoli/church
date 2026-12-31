import { CALLER_CAPABILITIES_QUERY_KEY } from '@/shared/hooks/use-caller-capabilities';
import { INVITATIONS_QUERY_KEY } from '@/shared/invitations/invitations-query-key';
import type {
  ResetAfterSelfDemotionInput,
  SelfDemotionReset,
} from '@/shared/ministry-membership/authority-refresh.types';
import {
  peopleDetailQueryKey,
  peopleQueryKey,
} from '@/shared/people/people-query-keys';
import { MINISTRIES_QUERY_KEY } from '@/shared/queries/ministry-queries';
import { clearMyScheduleCache } from '@/shared/utils/my-schedule-storage';

/**
 * The caller's own reach shrank: drop every authority-dependent projection,
 * the Modules' and the copies on this device included, before refetching, and
 * report whether the member detail is still readable. Capabilities go first so
 * nothing privileged renders on stale authority.
 */
export async function resetAfterSelfDemotion({
  queryClient,
  churchId,
  memberId,
  accessReads,
}: ResetAfterSelfDemotionInput): Promise<SelfDemotionReset> {
  await queryClient.resetQueries({ queryKey: CALLER_CAPABILITIES_QUERY_KEY });
  // A stored copy would show the old content until its page's read lands.
  clearMyScheduleCache();
  const privileged = [
    MINISTRIES_QUERY_KEY,
    INVITATIONS_QUERY_KEY,
    peopleQueryKey({ churchId }),
    ...accessReads,
  ];
  await Promise.all(
    privileged.map((queryKey) => queryClient.resetQueries({ queryKey })),
  );
  const detailKey = peopleDetailQueryKey({ churchId, memberId });
  const detail = queryClient.getQueryState(detailKey);
  return { detailReadable: detail?.status === 'success' };
}
