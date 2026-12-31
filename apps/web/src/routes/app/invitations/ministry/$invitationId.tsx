import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { formatRelative, parseInstant } from '@lunalabs/time';
import { useMutation, useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { ArrowRight, CircleCheck } from 'lucide-react';
import { useState } from 'react';
import { DeletedAccountName } from '@/components/deleted-account-name';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import {
  Alert,
  CHURCH_ACCESS_LABELS,
  DeclinedNotice,
  InvitationFact,
  RequestFailedAlert,
  StatusFailedNotice,
  UnavailableNotice,
  WrongLoginNotice,
} from '@/features/core/invitations/components/invitation-review-parts';
import { VolunteerTransferFlow } from '@/features/core/volunteer-transfer';
import { InvitationFrame } from '@/routes/app/invitations/-invitation-frame';
import type {
  AcceptedInvitationReviewProps,
  AcceptFailureDescription,
  DescribeAcceptFailureInput,
  DescribeDeclineFailureInput,
  MinistryInvitationContentProps,
  RedeemableInvitationCardProps,
  ReturnTargetInput,
  ReviewedMinistryGrantProps,
} from '@/routes/app/invitations/ministry/-ministry-invitation.types';
import { KindChip } from '@/shared/components/kind-chip';
import { useContinueToChurch } from '@/shared/hooks/use-continue-to-church';
import { DocumentTitle } from '@/shared/hooks/use-document-title';
import { useSignOut } from '@/shared/hooks/use-sign-out';
import { formatDayOf } from '@/shared/utils/church-time';
import { activeChurchStatusQuery } from '@/shared/utils/entry-gate-cache';
import { randomId } from '@/shared/utils/id';
import { invitationRefusalOf } from '@/shared/utils/invitation-refusal';
import { shouldRetry } from '@/utils/api';
import { redemptionApi } from '@/utils/api-instances';

export const Route = createFileRoute('/app/invitations/ministry/$invitationId')(
  {
    component: MinistryInvitationRoute,
  },
);

function describeAcceptFailure({
  outcome,
}: DescribeAcceptFailureInput): AcceptFailureDescription {
  if (outcome.kind === 'retryable-failure') {
    return {
      title: m.common_generic_error_title(),
      description: m.ministry_invitation_accept_retry_description(),
      canRetry: true,
    };
  }
  return {
    title: m.ministry_invitation_unavailable_title(),
    description: m.ministry_invitation_unavailable_signed_in_description(),
    canRetry: false,
  };
}

function describeDeclineFailure({
  outcome,
}: DescribeDeclineFailureInput): string {
  return outcome.kind === 'identity-mismatch'
    ? m.ministry_invitation_wrong_login_title()
    : m.ministry_invitation_unavailable_title();
}

function returnTarget({ invitationId }: ReturnTargetInput): string {
  return `/app/invitations/ministry/${invitationId}`;
}

function MinistryInvitationRoute() {
  const { invitationId } = Route.useParams();
  const { session } = Route.useRouteContext();
  // The path's own segments are not crumbs: Home › Ministry invitation.
  const breadcrumbOverrides = [
    { segment: 'invitations', label: null },
    { segment: 'ministry', label: null },
    { segment: invitationId, label: m.breadcrumb_ministry_invitation() },
  ];

  return (
    <InvitationFrame
      userId={session.data?.user.id ?? null}
      breadcrumbOverrides={breadcrumbOverrides}
      centred
    >
      <MinistryInvitationContent invitationId={invitationId} />
    </InvitationFrame>
  );
}

function MinistryInvitationContent({
  invitationId,
}: MinistryInvitationContentProps) {
  const signOut = useSignOut();
  const [idempotencyKey] = useState(() => randomId());
  const [confirmingDecline, setConfirmingDecline] = useState(false);

  const statusQuery = useQuery({
    queryKey: ['redemption', 'ministry-invitation', invitationId],
    queryFn: () => redemptionApi.getMinistryInvitationStatus(invitationId),
    // The page shows its own error and Retry, so nobody waits on a skeleton.
    retry: (failureCount, error) =>
      shouldRetry({ failureCount, error, serverErrorRetries: 1 }),
    meta: { showsOwnError: true },
  });

  const continueToChurch = useContinueToChurch();
  const { data: gate } = useQuery(activeChurchStatusQuery());

  const acceptMutation = useMutation({
    mutationFn: (reviewToken: string) =>
      redemptionApi
        .acceptMinistryInvitation(invitationId, {
          idempotencyKey,
          reviewToken,
        })
        .catch((error: unknown) => invitationRefusalOf({ error })),
    onSuccess: async (outcome) => {
      // Nothing was granted: show the refreshed offer for a fresh acceptance.
      if (outcome.kind === 'offer-changed') {
        await statusQuery.refetch();
        return;
      }
      if (
        outcome.kind === 'full-success' &&
        statusQuery.data?.kind === 'redeemable'
      ) {
        // The invitation's Church, even when another one was active (#1574).
        await continueToChurch({
          churchId: outcome.churchId,
          homeNotice: { joinedMinistry: statusQuery.data.ministryName },
        });
        return;
      }
      // A double-submit or a second tab accepted first — the invitation is
      // still gone, so finish the same way the already-accepted screen does
      // rather than leaving the caller stuck on a stale form.
      if (outcome.kind === 'already-accepted') {
        await continueToChurch({ churchId: outcome.churchId });
      }
    },
  });

  const declineMutation = useMutation({
    mutationFn: () =>
      redemptionApi
        .declineMinistryInvitation(invitationId)
        .catch((error: unknown) => invitationRefusalOf({ error })),
    onSuccess: async (outcome) => {
      setConfirmingDecline(false);
      // Inside a Church: its Home announces it. Otherwise it ends in place (#1575).
      if (outcome.kind === 'declined' && gate?.status === 'resolved') {
        await continueToChurch({ homeNotice: { invitationDeclined: true } });
      }
    },
  });

  const continueMutation = useMutation({ mutationFn: continueToChurch });

  const handleLogOut = (): void => {
    signOut({
      to: '/login',
      search: { redirect: returnTarget({ invitationId }) },
    });
  };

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

  if (
    declineMutation.data?.kind === 'declined' &&
    gate?.status !== 'resolved' &&
    status?.kind === 'redeemable'
  ) {
    return <DeclinedNotice churchName={status.churchName} />;
  }

  if (!status || status.kind === 'unavailable') {
    return <UnavailableNotice />;
  }

  if (status.kind === 'identity-mismatch') {
    return (
      <WrongLoginNotice
        maskedEmail={status.maskedEmail}
        onLogOut={handleLogOut}
      />
    );
  }

  if (status.kind === 'already-accepted') {
    return (
      <AcceptedInvitationReview
        status={status}
        isContinuing={continueMutation.isPending}
        onContinue={() =>
          continueMutation.mutate({ churchId: status.churchId })
        }
      />
    );
  }

  if (acceptMutation.data?.kind === 'church-only') {
    const split = acceptMutation.data;
    // A user action after accept: covers the already-member split, where the server leaves the Active Church alone; idempotent otherwise.
    const continueToDestination = (): Promise<void> =>
      continueToChurch({ churchId: split.destinationChurchId });
    // The transfer also grants the Ministry: announce it as a plain accept does.
    const continueAfterTransfer = (): Promise<void> =>
      continueToChurch({
        churchId: split.destinationChurchId,
        homeNotice: { joinedMinistry: status.ministryName },
      });
    return (
      <VolunteerTransferFlow
        invitationId={invitationId}
        sourceChurchName={split.sourceChurchName}
        destinationChurchName={split.destinationChurchName}
        onContinueAsMember={continueToDestination}
        onTransferred={continueAfterTransfer}
      />
    );
  }

  const { data: acceptData } = acceptMutation;
  const { data: declineData } = declineMutation;
  return (
    <RedeemableInvitationCard
      status={status}
      confirmingDecline={confirmingDecline}
      isAccepting={acceptMutation.isPending}
      isDeclining={declineMutation.isPending}
      offerChanged={acceptData?.kind === 'offer-changed'}
      acceptOutcome={
        acceptData &&
        acceptData.kind !== 'full-success' &&
        acceptData.kind !== 'already-accepted' &&
        acceptData.kind !== 'offer-changed'
          ? acceptData
          : null
      }
      declineOutcome={
        declineData && declineData.kind !== 'declined' ? declineData : null
      }
      requestError={acceptMutation.error ?? declineMutation.error}
      onAccept={() => acceptMutation.mutate(status.reviewToken)}
      onRequestDecline={() => setConfirmingDecline(true)}
      onCancelDecline={() => setConfirmingDecline(false)}
      onConfirmDecline={() => declineMutation.mutate()}
    />
  );
}

/** What the recipient accepted, read-only, with Continuar into the Church. */
function AcceptedInvitationReview({
  status,
  isContinuing,
  onContinue,
}: AcceptedInvitationReviewProps) {
  const isLeader = status.ministryAccessLevel === 'leader';
  const acceptedOn = formatDayOf({
    value: status.acceptedAt,
    timeZone: status.churchTimeZone,
  });
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <KindChip
          category="ministries"
          icon={CircleCheck}
          className="size-11!"
        />
        <div className="space-y-1">
          <DocumentTitle
            name={m.ministry_invitation_accepted_on({ date: acceptedOn })}
          />
          <h1 className="text-balance font-semibold text-2xl tracking-tight">
            {m.ministry_invitation_accepted_on({ date: acceptedOn })}
          </h1>
          <p className="text-pretty text-muted-foreground">
            {m.ministry_invitation_accepted_from({
              // No name: the sender deleted their account (spec #1545).
              inviterName: status.inviterName ?? m.person_deleted_account(),
              ministryName: status.ministryName,
            })}
          </p>
        </div>
      </div>
      <dl className="surface-subtle grid gap-4 p-4">
        <div className="grid gap-0.5">
          <dt className="text-muted-foreground text-sm">
            {m.ministry_invitation_ministry_label()}
          </dt>
          <dd className="font-medium">{status.ministryName}</dd>
        </div>
        <div className="grid gap-0.5">
          <dt className="text-muted-foreground text-sm">
            {m.ministry_invitation_accepted_joins_as()}
          </dt>
          <dd className="font-medium">
            {isLeader
              ? m.ministry_invitation_accepted_leader()
              : m.ministry_invitation_access_volunteer()}
          </dd>
        </div>
        {isLeader ? null : (
          <div className="grid gap-1.5">
            <dt className="text-muted-foreground text-sm">
              {m.ministry_invitation_roles_label()}
            </dt>
            <dd>
              {status.roleNames.length === 0 ? (
                <span className="font-medium">
                  {m.ministry_invitation_roles_none()}
                </span>
              ) : (
                <ul
                  aria-label={m.ministry_invitation_roles_label()}
                  className="flex flex-wrap gap-2"
                >
                  {status.roleNames.map((roleName) => (
                    <li key={roleName}>
                      <Badge variant="outline" className="h-7 px-2.5 text-sm">
                        {roleName}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        )}
      </dl>
      <Button
        className="min-h-11 w-full"
        disabled={isContinuing}
        onClick={onContinue}
      >
        {m.ministry_invitation_accepted_continue()}
        {isContinuing ? <Spinner /> : <ArrowRight />}
      </Button>
    </div>
  );
}

/** One Ministry grant of the reviewed offer, as a region named after its Ministry. */
function ReviewedMinistryGrant({ ministry }: ReviewedMinistryGrantProps) {
  const accessLevelLabel =
    ministry.ministryAccessLevel === 'leader'
      ? m.ministry_invitation_access_leader()
      : m.ministry_invitation_access_volunteer();
  const rolesLabel =
    ministry.roleNames.length > 0
      ? ministry.roleNames.join(', ')
      : m.ministry_invitation_roles_none();
  const expiresIn = formatRelative({
    instant: parseInstant({ value: ministry.expiresAt }),
    timeZone: 'UTC',
    locale: getLocale(),
  });
  return (
    <section
      aria-label={ministry.ministryName}
      className="rounded-lg border border-border p-3"
    >
      <dl className="space-y-2">
        <InvitationFact
          label={m.ministry_invitation_ministry_label()}
          value={ministry.ministryName}
        />
        <InvitationFact
          label={m.ministry_invitation_accepted_joins_as()}
          value={accessLevelLabel}
        />
        <InvitationFact
          label={m.ministry_invitation_roles_label()}
          value={rolesLabel}
        />
        <InvitationFact
          label={m.ministry_invitation_inviter_label()}
          value={ministry.inviterName ?? <DeletedAccountName />}
        />
        <InvitationFact
          label={m.ministry_invitation_expires_label()}
          value={expiresIn}
        />
      </dl>
    </section>
  );
}

function RedeemableInvitationCard({
  status,
  offerChanged,
  confirmingDecline,
  isAccepting,
  isDeclining,
  acceptOutcome,
  declineOutcome,
  requestError,
  onAccept,
  onRequestDecline,
  onCancelDecline,
  onConfirmDecline,
}: RedeemableInvitationCardProps) {
  const { ministryName, churchName, churchAccessLevel, ministries } = status;
  const isBundle = status.invitationKind === 'chained';
  const acceptFailure = acceptOutcome
    ? describeAcceptFailure({ outcome: acceptOutcome })
    : null;
  const churchAccessLabel = churchAccessLevel
    ? CHURCH_ACCESS_LABELS[churchAccessLevel]()
    : m.ministry_invitation_church_access_existing();
  const declineNotice = isBundle
    ? m.ministry_invitation_decline_notice_chained()
    : m.ministry_invitation_decline_notice_ministry_only({ ministryName });

  return (
    <div className="space-y-5">
      <div className="space-y-1.5 border-border border-b pb-4">
        <DocumentTitle
          name={
            isBundle
              ? m.ministry_invitation_bundle_title({ churchName })
              : m.ministry_invitation_title({ ministryName })
          }
        />
        <h1 className="text-balance font-semibold text-2xl tracking-tight">
          {isBundle
            ? m.ministry_invitation_bundle_title({ churchName })
            : m.ministry_invitation_title({ ministryName })}
        </h1>
        <p className="text-pretty text-muted-foreground text-sm">
          {m.ministry_invitation_intro({ churchName })}
        </p>
      </div>

      {offerChanged ? (
        <Alert>
          <p className="font-medium">
            {m.ministry_invitation_offer_changed_title()}
          </p>
          <p className="text-muted-foreground">
            {m.ministry_invitation_offer_changed_description()}
          </p>
        </Alert>
      ) : null}

      <dl className="space-y-2">
        <InvitationFact
          label={m.ministry_invitation_church_access_label()}
          value={churchAccessLabel}
        />
      </dl>

      {isBundle ? (
        <p className="text-pretty text-sm">
          {m.ministry_invitation_bundle_explainer()}
        </p>
      ) : null}

      <div className="space-y-3">
        <h2 className="font-medium text-sm">
          {m.ministry_invitation_grants_heading()}
        </h2>
        {ministries.map((ministry) => (
          <ReviewedMinistryGrant
            key={ministry.invitationId}
            ministry={ministry}
          />
        ))}
      </div>

      {acceptFailure ? (
        <Alert>
          <p className="font-medium">{acceptFailure.title}</p>
          <p className="text-muted-foreground">{acceptFailure.description}</p>
        </Alert>
      ) : null}

      {declineOutcome ? (
        <Alert>{describeDeclineFailure({ outcome: declineOutcome })}</Alert>
      ) : null}

      {requestError ? <RequestFailedAlert error={requestError} /> : null}

      <Button
        className="w-full"
        disabled={
          isAccepting || (acceptFailure ? !acceptFailure.canRetry : false)
        }
        onClick={onAccept}
      >
        {isAccepting ? <Spinner /> : null}
        {isAccepting
          ? m.ministry_invitation_accepting()
          : m.ministry_invitation_accept()}
      </Button>

      {confirmingDecline ? (
        <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
          <p className="text-sm">{declineNotice}</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              disabled={isDeclining}
              onClick={onCancelDecline}
            >
              {m.ministry_invitation_decline_cancel()}
            </Button>
            <Button
              variant="destructive"
              disabled={isDeclining}
              onClick={onConfirmDecline}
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
          onClick={onRequestDecline}
        >
          {m.ministry_invitation_decline()}
        </Button>
      )}
    </div>
  );
}
