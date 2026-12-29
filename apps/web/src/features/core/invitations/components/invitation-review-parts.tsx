import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import { useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import { ArrowRight, CircleAlert, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type {
  AlertProps,
  AlreadyAcceptedNoticeProps,
  ChurchAccessLevel,
  DeclinedNoticeProps,
  InvitationFactProps,
  RequestFailedAlertProps,
  StatusFailedNoticeProps,
  WrongLoginNoticeProps,
} from '@/features/core/invitations/components/invitation-review-parts.types';
import { DocumentTitle } from '@/shared/hooks/use-document-title';
import { useSignOut } from '@/shared/hooks/use-sign-out';
import { activeChurchStatusQuery } from '@/shared/utils/entry-gate-cache';

const THROTTLED_STATUS = 429;

export const CHURCH_ACCESS_LABELS: Record<ChurchAccessLevel, () => string> = {
  member: m.join_church_access_member,
  admin: m.join_church_access_admin,
};

export function Alert({ children }: AlertProps) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/8 px-4 py-3"
    >
      <CircleAlert className="mt-0.5 size-5 shrink-0 text-destructive" />
      <div className="text-sm">{children}</div>
    </div>
  );
}

/**
 * A failure that says nothing about the invitation (no answer, server error,
 * too many requests): retrying may work, so it is never "not available" (#1581).
 */
export function isPassingFailure(error: unknown): boolean {
  if (!isAxiosError(error) || !error.response) return true;
  const { status } = error.response;
  return status === THROTTLED_STATUS || status >= 500;
}

/**
 * An accept, decline or confirm request that failed outright (server error,
 * no answer, too many requests): nothing changed, so the action stays
 * usable (#1578).
 */
export function RequestFailedAlert({ error }: RequestFailedAlertProps) {
  const throttled =
    isAxiosError(error) && error.response?.status === THROTTLED_STATUS;
  return (
    <Alert>
      {throttled ? (
        <>
          <p className="font-medium">
            {m.ministry_invitation_throttled_title()}
          </p>
          <p className="text-muted-foreground">
            {m.ministry_invitation_throttled_description()}
          </p>
        </>
      ) : (
        <p className="font-medium">{m.common_generic_error()}</p>
      )}
    </Alert>
  );
}

/** Tells a signed-in person the invitation is gone and to ask for a new one, with Voltar. */
export function UnavailableNotice() {
  return (
    <div className="space-y-4">
      <DocumentTitle
        name={m.ministry_invitation_unavailable_title()}
        rank="state"
      />
      <Alert>
        <h1 className="font-medium">
          {m.ministry_invitation_unavailable_title()}
        </h1>
        <p className="text-muted-foreground">
          {m.ministry_invitation_unavailable_signed_in_description()}
        </p>
      </Alert>
      <BackOrHomeButton />
    </div>
  );
}

/** Voltar: back to the previous in-app page when there is one, otherwise Início. */
function BackOrHomeButton() {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const handleClick = (): void => {
    if (canGoBack) {
      router.history.back();
      return;
    }
    void router.navigate({ to: '/app' });
  };
  return (
    <Button variant="outline" onClick={handleClick}>
      {m.ministry_invitation_back()}
    </Button>
  );
}

/** The invitation couldn't be read: only a real refusal says it is gone; anything passing offers a retry (#1581). */
export function StatusFailedNotice({
  error,
  isRetrying,
  onRetry,
}: StatusFailedNoticeProps) {
  if (!isPassingFailure(error)) return <UnavailableNotice />;
  return (
    <div className="space-y-4">
      <RequestFailedAlert error={error} />
      <Button variant="outline" disabled={isRetrying} onClick={onRetry}>
        {m.ministry_invitation_retry()}
      </Button>
    </div>
  );
}

export function WrongLoginNotice({
  maskedEmail,
  onLogOut,
  withIcon = true,
}: WrongLoginNoticeProps) {
  return (
    <div className="space-y-4">
      {withIcon ? (
        <div className="flex size-11 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
          <ShieldAlert className="size-5" />
        </div>
      ) : null}
      <DocumentTitle
        name={m.ministry_invitation_wrong_login_title()}
        rank="state"
      />
      <h1 className="text-balance font-semibold text-2xl tracking-tight">
        {m.ministry_invitation_wrong_login_title()}
      </h1>
      <p className="text-pretty text-muted-foreground text-sm">
        {m.ministry_invitation_wrong_login_description({ maskedEmail })}
      </p>
      <Button onClick={onLogOut}>{m.ministry_invitation_logout()}</Button>
    </div>
  );
}

export function AlreadyAcceptedNotice({
  isPending,
  onContinue,
}: AlreadyAcceptedNoticeProps) {
  return (
    <div className="space-y-4">
      <DocumentTitle name={m.ministry_invitation_already_accepted_title()} />
      <h1 className="text-balance font-semibold text-2xl tracking-tight">
        {m.ministry_invitation_already_accepted_title()}
      </h1>
      <p className="text-pretty text-muted-foreground text-sm">
        {m.ministry_invitation_already_accepted_description()}
      </p>
      <Button className="w-full" disabled={isPending} onClick={onContinue}>
        {m.ministry_invitation_continue_home()}
        {isPending ? <Spinner /> : <ArrowRight />}
      </Button>
    </div>
  );
}

export function InvitationFact({ label, value }: InvitationFactProps) {
  return (
    <div className="flex justify-between gap-4 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium">{value}</dd>
    </div>
  );
}

/**
 * A decline ends on the invitation itself, with one button to the person's
 * home (#1575): the Active Church's Home, the Church lobby when none is
 * chosen, or only "Sair" for someone with no Church.
 */
export function DeclinedNotice({ churchName }: DeclinedNoticeProps) {
  const navigate = useNavigate();
  const signOut = useSignOut();
  const { data: gate } = useQuery(activeChurchStatusQuery());
  const home =
    gate?.status === 'resolved'
      ? {
          label: m.ministry_invitation_continue_home(),
          onClick: () => void navigate({ to: '/app' }),
        }
      : gate?.status === 'selection_required'
        ? {
            label: m.invitation_declined_choose_church(),
            onClick: () => void navigate({ to: '/app/select-church' }),
          }
        : { label: m.ministry_invitation_logout(), onClick: () => signOut() };
  return (
    <div className="space-y-4">
      <div className="space-y-1.5" role="status">
        <DocumentTitle name={m.join_declined_title()} />
        <h1 className="text-balance font-semibold text-2xl tracking-tight">
          {m.join_declined_title()}
        </h1>
        <p className="text-pretty text-muted-foreground text-sm">
          {m.invitation_declined_description({ churchName })}
        </p>
      </div>
      <Button className="w-full" onClick={home.onClick}>
        {home.label}
      </Button>
    </div>
  );
}
