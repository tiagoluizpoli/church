import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { addresseeOf } from './components/invitation-parts';
import type {
  ChurchKeyInput,
  InvitationKeyInput,
  InvitationKind,
  ListKeyInput,
  UseInvitationInput,
  UseInvitationListInput,
} from './invitation-queries.types';
import type { BreadcrumbSegmentOverride } from '@/components/app-shell';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { INVITATIONS_QUERY_KEY } from '@/shared/invitations/invitations-query-key';
import { invitationsApi } from '@/utils/api-instances';

/** Church, then filters: a switch of either reads another key and restarts at the first page. */
export function invitationListQueryKey({ churchId, filters }: ListKeyInput) {
  return [...INVITATIONS_QUERY_KEY, churchId, 'list', filters ?? {}] as const;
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
      label:
        invitation.isError || !invitation.data
          ? null
          : addresseeOf(invitation.data),
    },
  ];
}

export type { InvitationFilters } from './invitation-queries.types';
