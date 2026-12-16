import { INVITATIONS_QUERY_KEY } from '@/features/invitations/invitation-queries';
import type {
  ResetAfterSelfDemotionInput,
  SelfDemotionReset,
} from '@/features/people/authority-refresh.types';
import { CALLER_CAPABILITIES_QUERY_KEY } from '@/shared/hooks/use-caller-capabilities';
import {
  peopleDetailQueryKey,
  peopleQueryKey,
} from '@/shared/people/people-query-keys';
import { MINISTRIES_QUERY_KEY } from '@/shared/queries/ministry-queries';

/**
 * The caller's own reach shrank: drop every authority-dependent projection,
 * the Modules' included, before refetching, and report whether the member
 * detail is still readable. Capabilities go first so nothing privileged
 * renders on stale authority.
 */
export async function resetAfterSelfDemotion({
  queryClient,
  churchId,
  memberId,
  accessReads,
}: ResetAfterSelfDemotionInput): Promise<SelfDemotionReset> {
  await queryClient.resetQueries({ queryKey: CALLER_CAPABILITIES_QUERY_KEY });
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
