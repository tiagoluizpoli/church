import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import type {
  MinistryCandidatesKeyInput,
  MinistryMembersKeyInput,
  MinistryMembersRootKeyInput,
  UseMinistryCandidatesInput,
  UseMinistryMembersInput,
} from '@/features/ministries/ministry-members-queries.types';
import { MINISTRIES_QUERY_KEY } from '@/features/ministries/ministry-queries';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { adminApi } from '@/utils/api-instances';

/** The server's longest accepted name or e-mail search. */
export const MINISTRY_MEMBERS_SEARCH_MAX_LENGTH = 254;

/** Every Ministry's member lists (and their add candidates) in the Active Church. */
export function ministryMembersRootQueryKey({
  churchId,
}: MinistryMembersRootKeyInput) {
  return [...MINISTRIES_QUERY_KEY, churchId, 'members'] as const;
}

/** One Ministry's members beneath the Ministries root; without filters, every filter set of that Ministry. */
export function ministryMembersQueryKey({
  churchId,
  ministryId,
  filters,
}: MinistryMembersKeyInput) {
  const root = [...ministryMembersRootQueryKey({ churchId }), ministryId];
  return (filters ? [...root, filters] : root) as readonly unknown[];
}

/** Name-ordered pages of the Ministry's active members; every filter runs on the server. */
export function useMinistryMembers({
  ministryId,
  filters,
}: UseMinistryMembersInput) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useInfiniteQuery({
    queryKey: ministryMembersQueryKey({ churchId, ministryId, filters }),
    // Keeps the counts and filters on screen while a new filter set loads.
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      adminApi.listMinistryMembers(
        ministryId,
        pageParam ? { ...filters, cursor: pageParam } : filters,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });
}

/** Who could be added to the Ministry, beneath its members key so a refresh of one refreshes both. */
export function ministryCandidatesQueryKey({
  churchId,
  ministryId,
  search,
}: MinistryCandidatesKeyInput) {
  return [
    ...ministryMembersQueryKey({ churchId, ministryId }),
    'candidates',
    search ?? '',
  ] as const;
}

/** Name-ordered pages of the Church Members not in the Ministry; the search runs on the server. */
export function useMinistryCandidates({
  ministryId,
  search,
  enabled,
}: UseMinistryCandidatesInput) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  const params = search ? { search } : {};
  return useInfiniteQuery({
    queryKey: ministryCandidatesQueryKey({ churchId, ministryId, search }),
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      adminApi.listMinistryAddCandidates(
        ministryId,
        pageParam ? { ...params, cursor: pageParam } : params,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled,
  });
}
