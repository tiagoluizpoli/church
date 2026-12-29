import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { formatRelative, parseInstant } from '@lunalabs/time';
import { useMutation, useQuery } from '@tanstack/react-query';
import { createFileRoute, Navigate } from '@tanstack/react-router';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { WorkspaceIntroPanel } from '@/components/workspace-page';
import {
  Alert,
  AlreadyAcceptedNotice,
  CHURCH_ACCESS_LABELS,
  DeclinedNotice,
  InvitationFact,
  isPassingFailure,
  RequestFailedAlert,
  StatusFailedNotice,
  UnavailableNotice,
  WrongLoginNotice,
} from '@/features/core/invitations/components/invitation-review-parts';
import { InvitationFrame } from '@/routes/app/invitations/-invitation-frame';
import type {
  AcceptFailure,
  ChurchInvitationReviewContentProps,
  ReturnTargetInput,
} from '@/routes/app/invitations/church/-church-invitation-review.types';
import { useContinueToChurch } from '@/shared/hooks/use-continue-to-church';
import { DocumentTitle } from '@/shared/hooks/use-document-title';
import { useSignOut } from '@/shared/hooks/use-sign-out';
import { randomId } from '@/shared/utils/id';
import { invitationRefusalOf } from '@/shared/utils/invitation-refusal';
import { shouldRetry } from '@/utils/api';
import { redemptionApi } from '@/utils/api-instances';

export const Route = createFileRoute(
  '/app/invitations/church/$invitationId/review',
)({
  component: ChurchInvitationReviewRoute,
});

function returnTarget({ invitationId }: ReturnTargetInput): string {
  return `/app/invitations/church/${invitationId}/review`;
}

function ChurchInvitationReviewRoute() {
  const { invitationId } = Route.useParams();
  const { session } = Route.useRouteContext();
  // The path's own segments are not crumbs: Home › Church invitation.
  const breadcrumbOverrides = [
    { segment: 'invitations', label: null },
    { segment: 'church', label: null },
    { segment: invitationId, label: m.breadcrumb_church_invitation() },
    { segment: 'review', label: null },
  ];

  return (
    <InvitationFrame
      userId={session.data?.user.id ?? null}
      breadcrumbOverrides={breadcrumbOverrides}
      centred
    >
      <ChurchInvitationReviewContent invitationId={invitationId} />
    </InvitationFrame>
  );
}

function ChurchInvitationReviewContent({
  invitationId,
}: ChurchInvitationReviewContentProps) {
  const signOut = useSignOut();
  const [idempotencyKey] = useState(() => randomId());
  const [confirmingDecline, setConfirmingDecline] = useState(false);

  const statusQuery = useQuery({
    queryKey: ['redemption', 'church-invitation', invitationId],
    queryFn: () => redemptionApi.getChurchInvitationReviewStatus(invitationId),
    // The page shows its own error and Retry, so nobody waits on a skeleton.
    retry: (failureCount, error) =>
      shouldRetry({ failureCount, error, serverErrorRetries: 1 }),
    meta: { showsOwnError: true },
  });

  const continueToChurch = useContinueToChurch();

  const acceptMutation = useMutation({
    mutationFn: (reviewToken: string) =>
      redemptionApi
        .acceptChurchInvitation(invitationId, {
          idempotencyKey,
          reviewToken,
        })
        .catch((error: unknown) => invitationRefusalOf({ error })),
    onSuccess: async (outcome) => {
      // Nothing was granted: show the refreshed offer for a fresh acceptance.
      // A refused login reads it again for the masked email to show.
      if (
        outcome.kind === 'offer-changed' ||
        outcome.kind === 'identity-mismatch'
      ) {
        await statusQuery.refetch();
        return;
      }
      // A double-submit or a second tab accepted first: finish the same way.
      if (
        outcome.kind === 'full-success' ||
        outcome.kind === 'already-accepted'
      ) {
        await continueToChurch({ churchId: outcome.churchId });
      }
    },
  });

  const declineMutation = useMutation({
    mutationFn: () => redemptionApi.declineChurchInvitation(invitationId),
    onSuccess: () => setConfirmingDecline(false),
  });

  const continueMutation = useMutation({ mutationFn: continueToChurch });

  const handleLogOut = (): void => {
    signOut({
      to: '/login',
      search: { redirect: returnTarget({ invitationId }) },
    });
  };

  if (
    declineMutation.data?.kind === 'declined' &&
    statusQuery.data?.kind === 'redeemable'
  ) {
    return <DeclinedNotice churchName={statusQuery.data.churchName} />;
  }

  if (statusQuery.isLoading) {
    return (
      <Pending label={m.ministry_invitation_loading()} className="space-y-4">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-10 w-full" />
      </Pending>
    );
  }

  if (statusQuery.isError) {
    return (
      <StatusFailedNotice
        error={statusQuery.error}
        isRetrying={statusQuery.isFetching}
        onRetry={() => statusQuery.refetch()}
      />
    );
  }

  const status = statusQuery.data;

  if (!status || status.kind === 'unavailable') {
    return <UnavailableNotice />;
  }

  // A pending Ministry half: the Ministry review covers the whole offer.
  if (status.kind === 'paired') {
    return (
      <Navigate
        to="/app/invitations/ministry/$invitationId"
        params={{ invitationId: status.ministryInvitationId }}
        replace
      />
    );
  }

  if (status.kind === 'identity-mismatch') {
    return (
      <WrongLoginNotice
        maskedEmail={status.maskedEmail}
        onLogOut={handleLogOut}
        // Refused on accept: the plain notice, without the arrival icon.
        withIcon={acceptMutation.data?.kind !== 'identity-mismatch'}
      />
    );
  }

  if (status.kind === 'already-accepted') {
    return (
      <AlreadyAcceptedNotice
        isPending={continueMutation.isPending}
        onContinue={() =>
          continueMutation.mutate({ churchId: status.churchId })
        }
      />
    );
  }

  const { data: acceptData } = acceptMutation;
  const acceptFailure: AcceptFailure | null =
    acceptData &&
    (acceptData.kind === 'retryable-failure' ||
      acceptData.kind === 'terminal-failure')
      ? acceptData
      : null;

  const canRetry = acceptFailure?.kind !== 'terminal-failure';
  // Stay busy through the hop home after a grant so a second click can't fire.
  const isAccepting =
    acceptMutation.isPending || acceptData?.kind === 'full-success';
  const isDeclining = declineMutation.isPending;
  const expiresIn = formatRelative({
    instant: parseInstant({ value: status.expiresAt }),
    timeZone: 'UTC',
    locale: getLocale(),
  });

  return (
    <WorkspaceIntroPanel
      title={m.church_invitation_review_title({
        churchName: status.churchName,
      })}
      description={m.church_invitation_review_intro({
        churchName: status.churchName,
      })}
    >
      <DocumentTitle
        name={m.church_invitation_review_title({
          churchName: status.churchName,
        })}
      />
      <div role="status" className="empty:hidden">
        {acceptData?.kind === 'offer-changed' ? (
          <Alert>
            <p className="font-medium">
              {m.ministry_invitation_offer_changed_title()}
            </p>
            <p className="text-muted-foreground">
              {m.ministry_invitation_offer_changed_description()}
            </p>
          </Alert>
        ) : null}
      </div>

      <dl className="space-y-2">
        {/* Nameless for a deleted account or the Platform Operator, as before signing in. */}
        {status.inviterName ? (
          <InvitationFact
            label={m.ministry_invitation_inviter_label()}
            value={status.inviterName}
          />
        ) : null}
        <InvitationFact
          label={m.ministry_invitation_church_access_label()}
          value={CHURCH_ACCESS_LABELS[status.churchAccessLevel]()}
        />
        <InvitationFact
          label={m.church_invitation_review_expires_label()}
          value={expiresIn}
        />
      </dl>

      {acceptFailure ? (
        <Alert>
          <p className="font-medium">
            {canRetry
              ? m.common_generic_error_title()
              : m.ministry_invitation_unavailable_title()}
          </p>
          <p className="text-muted-foreground">
            {canRetry
              ? m.church_invitation_review_accept_retry_description()
              : m.ministry_invitation_unavailable_signed_in_description()}
          </p>
        </Alert>
      ) : null}

      {acceptMutation.isError ? (
        <RequestFailedAlert error={acceptMutation.error} />
      ) : null}

      {declineMutation.isError ? (
        isPassingFailure(declineMutation.error) ? (
          <RequestFailedAlert error={declineMutation.error} />
        ) : (
          <Alert>{m.ministry_invitation_unavailable_title()}</Alert>
        )
      ) : null}

      <Button
        className="w-full"
        disabled={isAccepting || !canRetry}
        onClick={() => acceptMutation.mutate(status.reviewToken)}
      >
        {isAccepting ? <Spinner /> : null}
        {isAccepting
          ? m.ministry_invitation_accepting()
          : m.ministry_invitation_accept()}
      </Button>

      {confirmingDecline ? (
        <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
          <p className="text-sm">
            {m.church_invitation_review_decline_notice()}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              disabled={isDeclining}
              onClick={() => setConfirmingDecline(false)}
            >
              {m.ministry_invitation_decline_cancel()}
            </Button>
            <Button
              variant="destructive"
              disabled={isDeclining}
              onClick={() => declineMutation.mutate()}
            >
              {isDeclining ? <Spinner /> : null}
              {isDeclining
                ? m.ministry_invitation_declining()
                : m.ministry_invitation_decline_confirm()}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="ghost"
          className="w-full"
          disabled={isAccepting}
          onClick={() => setConfirmingDecline(true)}
        >
          {m.ministry_invitation_decline()}
        </Button>
      )}
    </WorkspaceIntroPanel>
  );
}
