import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import type {
  MinistryMembersKeyInput,
  UseMinistryMembersInput,
} from '@/features/ministries/ministry-members-queries.types';
import { MINISTRIES_QUERY_KEY } from '@/features/ministries/ministry-queries';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { adminApi } from '@/utils/api-instances';

/** The server's longest accepted name or e-mail search. */
export const MINISTRY_MEMBERS_SEARCH_MAX_LENGTH = 254;

/** One Ministry's members beneath the Ministries root; without filters, every filter set of that Ministry. */
export function ministryMembersQueryKey({
  churchId,
  ministryId,
  filters,
}: MinistryMembersKeyInput) {
  const root = [...MINISTRIES_QUERY_KEY, churchId, 'members', ministryId];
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
