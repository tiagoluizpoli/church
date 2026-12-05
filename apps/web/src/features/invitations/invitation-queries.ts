import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import type { BreadcrumbSegmentOverride } from '@/components/app-shell';
import type {
  GetInvitation200Kind,
  ListInvitationsParams,
} from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { invitationsApi } from '@/utils/api-instances';

/** Root of every Invitations read, scoped to the Active Church below it. */
export const INVITATIONS_QUERY_KEY = ['invitations'] as const;

type InvitationKind = GetInvitation200Kind;

interface ChurchKeyInput {
  churchId: string | undefined;
}

export type InvitationFilters = Omit<ListInvitationsParams, 'cursor' | 'limit'>;

interface ListKeyInput {
  churchId: string | undefined;
  filters?: InvitationFilters;
}

/** Church, then filters: a switch of either reads another key and restarts at the first page. */
export function invitationListQueryKey({ churchId, filters }: ListKeyInput) {
  return [...INVITATIONS_QUERY_KEY, churchId, 'list', filters ?? {}] as const;
}

interface UseInvitationListInput {
  filters: InvitationFilters;
}

/** Newest-first pages of invitations under the filters; Pending is the server default. */
export function useInvitationList({ filters }: UseInvitationListInput) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useInfiniteQuery({
    queryKey: invitationListQueryKey({ churchId, filters }),
    // Keeps the pickers on screen while a new filter set loads.
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      invitationsApi.listInvitations(
        pageParam ? { ...filters, cursor: pageParam } : filters,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });
}

interface InvitationKeyInput {
  churchId: string | undefined;
  kind: string;
  id: string;
}

/** One invitation beneath the Church root, so every resend or revoke refetches it with the list. */
export function invitationQueryKey({ churchId, kind, id }: InvitationKeyInput) {
  return [...INVITATIONS_QUERY_KEY, churchId, 'detail', kind, id] as const;
}

export function isInvitationKind(kind: string): kind is InvitationKind {
  return kind === 'church' || kind === 'ministry';
}

/** One invitation's facts; an unknown kind is never asked for. */
function invitationQuery({ churchId, kind, id }: InvitationKeyInput) {
  return {
    queryKey: invitationQueryKey({ churchId, kind, id }),
    queryFn: () => invitationsApi.getInvitation(kind as InvitationKind, id),
    enabled: isInvitationKind(kind) && id !== '',
  };
}

type UseInvitationInput = Omit<InvitationKeyInput, 'churchId'>;

export function useInvitation({ kind, id }: UseInvitationInput) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useQuery(invitationQuery({ churchId, kind, id }));
}

/** Hides the kind segment and names the id segment with the email once read, so a refused page leaks nothing. */
export function useInvitationBreadcrumbs({
  churchId,
}: ChurchKeyInput): BreadcrumbSegmentOverride[] {
  const { invitationKind, invitationId } = useParams({ strict: false });
  const invitation = useQuery(
    invitationQuery({
      churchId,
      kind: invitationKind ?? '',
      id: invitationId ?? '',
    }),
  );
  if (invitationKind === undefined || invitationId === undefined) return [];
  return [
    { segment: invitationKind, label: null },
    {
      segment: invitationId,
      label: invitation.isError ? null : (invitation.data?.email ?? null),
    },
  ];
}
