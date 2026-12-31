import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import type { BreadcrumbSegmentOverride } from '@/components/app-shell';
import type {
  UsePeopleListInput,
  UsePersonInput,
} from '@/features/core/people/people-queries.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import {
  peopleDetailQueryKey,
  peopleListQueryKey,
} from '@/shared/people/people-query-keys';
import type { ChurchKeyInput } from '@/shared/people/people-query-keys.types';
import { peopleApi } from '@/utils/api-instances';

/** The server's longest accepted name or e-mail search. */
export const PEOPLE_SEARCH_MAX_LENGTH = 254;

/** Name-ordered pages of the members the caller may see. */
export function usePeopleList({ filters }: UsePeopleListInput) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useInfiniteQuery({
    queryKey: peopleListQueryKey({ churchId, filters }),
    // Keeps the pickers on screen while a new filter set loads.
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      peopleApi.listPeople(
        pageParam ? { ...filters, cursor: pageParam } : filters,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    meta: { showsOwnError: true },
  });
}

/** The member's scoped detail; a refusal is a result, not a retry. */
export function usePerson({
  memberId,
  enabled = true,
  refetchOnMount = true,
}: UsePersonInput) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useQuery({
    queryKey: peopleDetailQueryKey({ churchId, memberId }),
    queryFn: () => peopleApi.getPerson(memberId),
    meta: { showsOwnError: true },
    enabled,
    refetchOnMount,
  });
}

/** Names the member-id breadcrumb segment; stays hidden until a detail has resolved so a refused page leaks no name. */
export function usePersonBreadcrumb({
  churchId,
}: ChurchKeyInput): BreadcrumbSegmentOverride | null {
  const { memberId } = useParams({ strict: false });
  const person = useQuery({
    queryKey: peopleDetailQueryKey({ churchId, memberId: memberId ?? '' }),
    queryFn: () => peopleApi.getPerson(memberId ?? ''),
    meta: { showsOwnError: true },
    enabled: memberId !== undefined,
  });
  if (memberId === undefined) return null;
  return {
    segment: memberId,
    label: person.isError ? null : (person.data?.name ?? null),
  };
}
