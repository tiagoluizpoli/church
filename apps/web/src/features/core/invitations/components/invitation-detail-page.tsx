import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import type {
  Fact,
  InvitationDetailPageProps,
  InvitationDetailProps,
  InvitationFactInput,
} from './invitation-detail-page.types';
import {
  addresseeOf,
  Grants,
  isAddressable,
  RevokeDialog,
  useResend,
} from './invitation-parts';
import { DeletedAccountName } from '@/components/deleted-account-name';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import {
  isInvitationKind,
  useInvitation,
} from '@/features/core/invitations/invitation-queries';
import { FallbackPanel } from '@/shared/components/full-screen-fallback';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatInstantOf } from '@/shared/utils/church-time';
import { isNotFound } from '@/shared/utils/http-status';

const STATUS_LABELS = {
  pending: () => m.invitations_status_pending(),
  expired: () => m.invitations_status_expired(),
  accepted: () => m.invitations_status_accepted(),
  declined: () => m.invitations_status_declined(),
  revoked: () => m.invitations_status_revoked(),
} as const;

/** "Revogado por … em …" already says a person did it. */
const MANUAL_REVOCATION = 'manual';

const REVOCATION_REASONS: Record<string, () => string> = {
  'ministry-archived': () => m.invitations_revoke_reason_ministry_archived(),
  'replaced-by-direct-add': () =>
    m.invitations_revoke_reason_replaced_by_direct_add(),
};

function emailFact({ invitation, timeZone }: InvitationFactInput): string {
  const { state, sentAt } = invitation.emailDelivery;
  if (state === 'sent') {
    return sentAt
      ? m.invitations_email_sent({
          date: formatInstantOf({ value: sentAt, timeZone }),
        })
      : m.invitations_email_sent_unknown_time();
  }
  if (state === 'pending') return m.invitations_email_pending();
  if (state === 'failed') return m.invitations_email_failed();
  return m.invitations_email_unavailable();
}

/** "Revogado por … em … · motivo" and its kin; plain words when nothing was recorded. */
function closureFact({ invitation, timeZone }: InvitationFactInput): string {
  const { actor, at, reason } = invitation.closure ?? {};
  const date = at ? formatInstantOf({ value: at, timeZone }) : undefined;
  // An actor with no name deleted their account (spec #1545).
  const name = actor ? (actor.name ?? m.person_deleted_account()) : undefined;
  let fact = '';
  if (invitation.displayStatus === 'accepted') {
    if (date)
      fact = name
        ? m.invitations_accepted_by_on({ name, date })
        : m.invitations_accepted_on({ date });
  } else if (invitation.displayStatus === 'declined') {
    if (date)
      fact = name
        ? m.invitations_declined_by_on({ name, date })
        : m.invitations_declined_link_on({ date });
  } else if (date) {
    fact = name
      ? m.invitations_revoked_by_on({ name, date })
      : m.invitations_revoked_on({ date });
  }
  if (!fact) return m.invitations_closure_unavailable();
  if (reason === MANUAL_REVOCATION) return fact;
  const revocationReason = reason ? REVOCATION_REASONS[reason] : undefined;
  if (revocationReason) return `${fact} · ${revocationReason()}`;
  return reason
    ? `${fact} · ${m.invitations_closure_reason({ reason })}`
    : fact;
}

function factsOf({ invitation, timeZone }: InvitationFactInput): Fact[] {
  const when = (value: string) => formatInstantOf({ value, timeZone });
  const facts: Fact[] = [];
  if (invitation.status !== 'pending') {
    facts.push({
      key: 'closure',
      label: m.invitations_fact_closure(),
      value: closureFact({ invitation, timeZone }),
    });
  }
  facts.push({
    key: 'access',
    label: m.invitations_column_grants(),
    value: <Grants item={invitation} />,
  });
  if (invitation.roles.length > 0) {
    facts.push({
      key: 'roles',
      label: m.ministry_invitation_roles_label(),
      value: (
        <span className="flex flex-wrap gap-1.5">
          {invitation.roles.map((role) => (
            <Badge key={role.id} variant="outline">
              {role.name}
            </Badge>
          ))}
        </span>
      ),
    });
  }
  facts.push(
    {
      key: 'inviter',
      label: m.invitations_fact_inviter(),
      value: invitation.invitedBy.name ?? <DeletedAccountName />,
    },
    {
      key: 'created',
      label: m.invitations_fact_created(),
      value: when(invitation.createdAt),
    },
  );
  // Only an offer nobody answered or withdrew still expires, or did.
  const { displayStatus } = invitation;
  if (displayStatus === 'pending' || displayStatus === 'expired') {
    facts.push({
      key: 'expires',
      label:
        displayStatus === 'expired'
          ? m.invitation_fact_expired()
          : m.invitation_fact_expires(),
      value: when(invitation.expiresAt),
    });
  }
  facts.push({
    key: 'email',
    label: m.invitations_fact_email(),
    value: emailFact({ invitation, timeZone }),
  });
  if (invitation.lastResentAt) {
    facts.push({
      key: 'resent',
      label: m.invitation_fact_last_resent(),
      value: when(invitation.lastResentAt),
    });
  }
  return facts;
}

/** Reenviar and Revogar as body buttons, only where the server allows them. */
function Actions({ invitation }: InvitationDetailProps) {
  const { pending, resend } = useResend(invitation);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const addressable = isAddressable(invitation);
  const canResend = invitation.canResend && addressable;
  const canRevoke = invitation.canRevoke && addressable;
  if (!canResend && !canRevoke) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {canResend ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 md:min-h-0"
          disabled={pending}
          onClick={resend}
        >
          {pending ? <Spinner /> : null}
          {pending ? m.invitations_resending() : m.invitations_resend()}
        </Button>
      ) : null}
      {canRevoke ? (
        <>
          <Button
            type="button"
            variant="destructive"
            className="min-h-11 md:min-h-0"
            onClick={() => setRevokeOpen(true)}
          >
            {m.invitations_revoke()}
          </Button>
          <RevokeDialog
            item={invitation}
            open={revokeOpen}
            onOpenChange={setRevokeOpen}
          />
        </>
      ) : null}
    </div>
  );
}

/** Everything known about one invitation; a closed one is read-only. */
export function InvitationDetail({ invitation }: InvitationDetailProps) {
  const { churchTimezone } = useTimezone();
  return (
    <WorkspacePage>
      <WorkspaceIntroPanel
        title={addresseeOf(invitation)}
        // A long address must wrap inside the title on a phone.
        className="[overflow-wrap:anywhere]"
        autoFocusTitle
        aside={
          <Badge variant="outline">
            {STATUS_LABELS[invitation.displayStatus]()}
          </Badge>
        }
      />
      <Card className="surface-panel">
        <CardContent className="space-y-5">
          <section aria-label={m.invitation_page_facts_label()}>
            <dl className="grid gap-x-10 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
              {factsOf({ invitation, timeZone: churchTimezone }).map((fact) => (
                <div key={fact.key} className="min-w-0">
                  <dt className="text-muted-foreground text-xs">
                    {fact.label}
                  </dt>
                  <dd className="mt-1 text-foreground text-sm [overflow-wrap:anywhere]">
                    {fact.value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <Actions invitation={invitation} />
        </CardContent>
      </Card>
    </WorkspacePage>
  );
}

function NotFound() {
  return (
    <FallbackPanel
      role="status"
      title={m.invitation_page_not_found()}
      description={m.invitation_page_not_found_description()}
    >
      <Link
        to="/app/people/invitations"
        className={buttonVariants({
          variant: 'outline',
          className: 'min-h-11',
        })}
      >
        {m.invitation_page_back()}
      </Link>
    </FallbackPanel>
  );
}

/** Loads one invitation; a missing, foreign or out-of-scope one is the same not-found notice. */
export function InvitationDetailPage({ kind, id }: InvitationDetailPageProps) {
  const query = useInvitation({ kind, id });

  if (!isInvitationKind(kind)) return <NotFound />;
  if (query.isLoading) {
    return (
      <Pending className="space-y-3" label={m.invitation_page_loading()}>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-48 w-full" />
      </Pending>
    );
  }
  if (query.isError) {
    if (isNotFound(query.error)) {
      return <NotFound />;
    }
    return (
      <Alert variant="destructive">
        <AlertDescription className="flex items-center gap-3">
          <span>{m.invitation_page_load_failed()}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-11 md:min-h-0"
            onClick={() => query.refetch()}
          >
            {m.invitations_retry()}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  return query.data ? <InvitationDetail invitation={query.data} /> : null;
}
