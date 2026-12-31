import { appConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { formatRelative, nowAsDate, parseInstant } from '@lunalabs/time';
import { useForm } from '@tanstack/react-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createFileRoute,
  Link,
  Navigate,
  useNavigate,
} from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import { CircleAlert, MailCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import {
  DeclinedNotice,
  isPassingFailure,
} from '@/features/core/invitations/components/invitation-review-parts';
import { RedemptionCard } from '@/features/core/invitations/components/redemption-card';
import type {
  PreviewChurchInvitation200ChurchAccessLevel,
  PreviewChurchInvitation200MinistriesItemMinistryAccessLevel,
} from '@/infrastructure/api/churchAPI.schemas';
import { authClient } from '@/lib/auth-client';
import type {
  ChurchOnlyWarningSearch,
  DescribeRedemptionOutcomeInput,
  FieldErrorsProps,
  InvitationSummaryProps,
  NoticeProps,
  RedemptionFailureDescription,
  RemainingCooldownSecondsInput,
  SignedInReviewLinkProps,
  StatusOfInput,
} from '@/routes/invitations/church/-church-invitation.types';
import { DocumentTitle } from '@/shared/hooks/use-document-title';
import { finishRedemptionAtHome } from '@/shared/utils/active-church-switch';
import { leaveHomeNotice } from '@/shared/utils/home-notice';
import { randomId } from '@/shared/utils/id';
import { shouldRetry } from '@/utils/api';
import { redemptionApi } from '@/utils/api-instances';

export const Route = createFileRoute('/invitations/church/$invitationId')({
  component: ChurchInvitationJoinRoute,
});

const MIN_PASSWORD_LENGTH = 8;
const MS_PER_SECOND = 1000;

// Built per render so validation messages follow the active locale.
function joinFormSchema() {
  return z.object({
    code: z.string().regex(/^\d{6}$/, m.join_validation_code()),
    name: z.string().trim().min(1, m.join_validation_name()),
    password: z.string().min(MIN_PASSWORD_LENGTH, m.join_validation_password()),
  });
}

type JoinFormValues = z.infer<ReturnType<typeof joinFormSchema>>;

// In form order: a failed submit focuses the first invalid one.
const JOIN_FIELDS = ['code', 'name', 'password'] as const;

const CHURCH_ACCESS_LABELS: Record<
  PreviewChurchInvitation200ChurchAccessLevel,
  () => string
> = {
  member: m.join_church_access_member,
  admin: m.join_church_access_admin,
};

const MINISTRY_ACCESS_LABELS: Record<
  PreviewChurchInvitation200MinistriesItemMinistryAccessLevel,
  () => string
> = {
  volunteer: m.join_ministry_access_volunteer,
  leader: m.join_ministry_access_leader,
};

function remainingCooldownSeconds({
  codeSentAt,
  now,
}: RemainingCooldownSecondsInput): number {
  if (!codeSentAt) return 0;
  const { resendCooldownMs } = appConfig.verificationCode;
  const remainingMs = resendCooldownMs - (now - codeSentAt);
  return remainingMs > 0 ? Math.ceil(remainingMs / MS_PER_SECOND) : 0;
}

function statusOf({ error }: StatusOfInput): number | undefined {
  return isAxiosError(error) ? error.response?.status : undefined;
}

function describeRedemptionOutcome({
  outcome,
}: DescribeRedemptionOutcomeInput): RedemptionFailureDescription {
  // Retryable failures rolled every write back, so the same form can resubmit.
  if (outcome.kind === 'retryable-failure') {
    return {
      title: m.common_generic_error_title(),
      description: m.redemption_failure_retryable_description(),
      canRetry: true,
      clearCode: false,
    };
  }
  if (outcome.reason === 'VERIFICATION_FAILED') {
    return {
      title: m.redemption_failure_code_title(),
      description: m.redemption_failure_code_description(),
      canRetry: true,
      clearCode: true,
    };
  }
  if (outcome.reason === 'EMAIL_ALREADY_REGISTERED') {
    return {
      title: m.redemption_failure_registered_title(),
      description: m.redemption_failure_registered_description(),
      canRetry: false,
      clearCode: false,
      offersSignedInReview: true,
    };
  }
  return {
    title: m.redemption_failure_unavailable_title(),
    description: m.redemption_failure_unavailable_description(),
    canRetry: false,
    clearCode: false,
  };
}

/**
 * The public join page for a plain or paired Church Invitation, outside the
 * app shell. Step 1 reviews the invitation and sends a code to the addressed
 * email; step 2 takes the code, name and password.
 */
function ChurchInvitationJoinRoute() {
  const { invitationId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [idempotencyKey] = useState(() => randomId());
  const [confirmingDecline, setConfirmingDecline] = useState(false);
  const [codeSentAt, setCodeSentAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => nowAsDate().getTime());

  useEffect(() => {
    if (!codeSentAt) return;
    const interval = setInterval(
      () => setNow(nowAsDate().getTime()),
      MS_PER_SECOND,
    );
    return () => clearInterval(interval);
  }, [codeSentAt]);

  const session = authClient.useSession();

  const previewQuery = useQuery({
    queryKey: ['redemption', 'church-invitation', invitationId],
    queryFn: () => redemptionApi.previewChurchInvitation(invitationId),
    // The page shows its own error and Retry, so nobody waits on a skeleton.
    retry: (failureCount, error) =>
      shouldRetry({ failureCount, error, serverErrorRetries: 1 }),
    meta: { showsOwnError: true },
  });

  const requestCodeMutation = useMutation({
    mutationFn: () =>
      redemptionApi.requestChurchInvitationVerificationCode(invitationId),
    onSuccess: () => {
      const sentAt = nowAsDate().getTime();
      setNow(sentAt);
      setCodeSentAt(sentAt);
    },
  });

  function finishAtHome(notice?: ChurchOnlyWarningSearch): Promise<void> {
    return finishRedemptionAtHome({
      queryClient,
      // The redemption signed in around the auth client, so its session store
      // (Home greets from it) has to be told to read again.
      getSession: () => {
        authClient.$store.notify('$sessionSignal');
        return authClient.getSession();
      },
      navigateToHome: () => {
        if (notice) leaveHomeNotice(notice);
        void navigate({ to: '/app' });
      },
    });
  }

  const declineMutation = useMutation({
    mutationFn: () => redemptionApi.declineChurchInvitation(invitationId),
    onSettled: () => setConfirmingDecline(false),
  });

  const redeemMutation = useMutation({
    mutationFn: (values: JoinFormValues) =>
      redemptionApi.redeemChurchInvitation(invitationId, {
        ...values,
        idempotencyKey,
      }),
    onSuccess: async (outcome) => {
      if (outcome.kind === 'full-success') {
        await finishAtHome();
        return;
      }
      // Committed: the Church Membership stands, so Home warns about the Ministry.
      if (outcome.kind === 'church-only') {
        await finishAtHome({
          joinedChurch: outcome.destinationChurchName,
          invitedMinistry: outcome.ministryName,
        });
        return;
      }
      if (describeRedemptionOutcome({ outcome }).clearCode) {
        form.setFieldValue('code', '');
      }
    },
  });

  const form = useForm({
    defaultValues: { code: '', name: '', password: '' },
    onSubmit: async ({ value }) => {
      // A failed request shows through redeemMutation.isError; don't leak the rejection.
      await redeemMutation.mutateAsync(value).catch(() => undefined);
    },
    validators: { onSubmit: joinFormSchema() },
    onSubmitInvalid: ({ formApi }) => {
      const firstInvalid = JOIN_FIELDS.find(
        (name) => (formApi.getFieldMeta(name)?.errors.length ?? 0) > 0,
      );
      if (firstInvalid) document.getElementById(firstInvalid)?.focus();
    },
  });

  if (previewQuery.isLoading) {
    return (
      <RedemptionCard>
        <Pending label={m.join_loading()} className="space-y-4">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-10 w-full" />
        </Pending>
      </RedemptionCard>
    );
  }

  if (previewQuery.isError) {
    return (
      <RedemptionCard>
        {statusOf({ error: previewQuery.error }) === 429 ? (
          <Notice title={m.join_too_many_requests()} />
        ) : isPassingFailure(previewQuery.error) ? (
          <Notice title={m.common_generic_error()}>
            <Button
              type="button"
              variant="outline"
              disabled={previewQuery.isFetching}
              onClick={() => previewQuery.refetch()}
            >
              {m.common_retry()}
            </Button>
          </Notice>
        ) : (
          <UnavailableNotice />
        )}
      </RedemptionCard>
    );
  }

  const preview = previewQuery.data;
  if (!preview) return null;

  const outcome = redeemMutation.data;
  if (outcome?.kind === 'full-success' || outcome?.kind === 'church-only') {
    return (
      <RedemptionCard>
        <p className="text-muted-foreground text-sm">{m.join_welcome()}</p>
      </RedemptionCard>
    );
  }

  // A paired offer is reviewed signed in through any of its Ministry halves.
  const reviewInvitationId = preview.ministries[0]?.invitationId;

  // The invited account is already signed in: skip the join form.
  const sessionEmail = session.data?.user.email;
  if (
    reviewInvitationId === undefined &&
    sessionEmail?.toLowerCase() === preview.email.toLowerCase()
  ) {
    return (
      <Navigate
        to="/app/invitations/church/$invitationId/review"
        params={{ invitationId }}
        replace
      />
    );
  }

  if (declineMutation.isSuccess) {
    return (
      <RedemptionCard>
        {session.data ? (
          <DeclinedNotice churchName={preview.churchName} />
        ) : (
          <div className="space-y-1.5">
            <DocumentTitle name={m.join_declined_title()} />
            <h1 className="font-semibold text-2xl tracking-tight">
              {m.join_declined_title()}
            </h1>
            <p className="text-muted-foreground text-sm">
              {m.join_declined_description()}
            </p>
          </div>
        )}
      </RedemptionCard>
    );
  }

  if (declineMutation.isError && !isPassingFailure(declineMutation.error)) {
    return (
      <RedemptionCard>
        <UnavailableNotice />
      </RedemptionCard>
    );
  }

  const failure = outcome ? describeRedemptionOutcome({ outcome }) : null;
  const cooldownSeconds = remainingCooldownSeconds({ codeSentAt, now });
  // Only a real 429 says "too many requests"; any other passing failure is generic (#1581).
  const passingFailures = [declineMutation, requestCodeMutation].filter(
    (mutation) => mutation.isError,
  );
  const codeRequestThrottled =
    statusOf({ error: requestCodeMutation.error }) === 429;
  const codeRequestFailed =
    requestCodeMutation.isError &&
    !codeRequestThrottled &&
    statusOf({ error: requestCodeMutation.error }) !== 404;
  const codeRequestUnavailable =
    requestCodeMutation.isError &&
    statusOf({ error: requestCodeMutation.error }) === 404;

  if (codeRequestUnavailable) {
    return (
      <RedemptionCard>
        <UnavailableNotice />
      </RedemptionCard>
    );
  }

  return (
    <RedemptionCard>
      <InvitationSummary preview={preview} />

      {codeSentAt === null ? (
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="invitation-email">{m.join_email_label()}</Label>
            <Input id="invitation-email" value={preview.email} readOnly />
          </div>
          {passingFailures.length > 0 ? (
            <Notice
              title={
                passingFailures.some(
                  (mutation) => statusOf({ error: mutation.error }) === 429,
                )
                  ? m.join_too_many_requests()
                  : m.common_generic_error()
              }
            />
          ) : null}
          <p className="text-pretty text-muted-foreground text-sm">
            {m.join_send_code_hint()}
          </p>
          <Button
            type="button"
            className="w-full"
            disabled={requestCodeMutation.isPending}
            onClick={() => requestCodeMutation.mutate()}
          >
            {requestCodeMutation.isPending ? <Spinner /> : <MailCheck />}
            {requestCodeMutation.isPending
              ? m.join_sending_code()
              : m.join_send_code()}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            disabled={declineMutation.isPending}
            onClick={() => setConfirmingDecline(true)}
          >
            {m.join_decline()}
          </Button>
          <SignedInReviewPrompt
            churchInvitationId={invitationId}
            ministryInvitationId={reviewInvitationId}
          />
          <AlertDialog
            open={confirmingDecline}
            onOpenChange={setConfirmingDecline}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {m.join_decline_confirm_title()}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {m.join_decline_confirm_description({
                    churchName: preview.churchName,
                  })}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel size="touch">
                  {m.join_decline_cancel()}
                </AlertDialogCancel>
                <AlertDialogAction
                  size="touch"
                  variant="destructive"
                  disabled={declineMutation.isPending}
                  onClick={() => declineMutation.mutate()}
                >
                  {declineMutation.isPending ? <Spinner /> : null}
                  {declineMutation.isPending
                    ? m.join_declining()
                    : m.join_decline_confirm()}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            form.handleSubmit();
          }}
          className="space-y-4"
        >
          <p className="text-muted-foreground text-sm">
            {m.join_code_sent({ email: preview.email })}
          </p>

          {redeemMutation.isError ? (
            <Notice
              title={
                statusOf({ error: redeemMutation.error }) === 429
                  ? m.join_too_many_requests()
                  : m.common_generic_error()
              }
            />
          ) : null}

          {failure ? (
            <Notice title={failure.title} description={failure.description}>
              {failure.offersSignedInReview ? (
                <SignedInReviewLink
                  churchInvitationId={invitationId}
                  ministryInvitationId={reviewInvitationId}
                />
              ) : null}
            </Notice>
          ) : null}

          <form.Field name="code">
            {(field) => (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor={field.name}>{m.join_code_label()}</Label>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto px-0 max-md:min-h-11"
                    disabled={
                      requestCodeMutation.isPending || cooldownSeconds > 0
                    }
                    onClick={() => requestCodeMutation.mutate()}
                  >
                    {cooldownSeconds > 0
                      ? m.join_resend_in({ seconds: String(cooldownSeconds) })
                      : m.join_resend_code()}
                  </Button>
                </div>
                <Input
                  id={field.name}
                  name={field.name}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-invalid={field.state.meta.errors.length > 0}
                  aria-describedby={`${field.name}-messages`}
                />
                <FieldErrors
                  id={`${field.name}-messages`}
                  errors={field.state.meta.errors}
                >
                  {codeRequestThrottled || codeRequestFailed ? (
                    <p role="alert" className="text-destructive text-xs">
                      {codeRequestThrottled
                        ? m.join_too_many_requests()
                        : m.common_generic_error()}
                    </p>
                  ) : null}
                </FieldErrors>
              </div>
            )}
          </form.Field>

          <form.Field name="name">
            {(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>{m.join_name_label()}</Label>
                <Input
                  id={field.name}
                  name={field.name}
                  autoComplete="name"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-invalid={field.state.meta.errors.length > 0}
                  aria-describedby={`${field.name}-messages`}
                />
                <FieldErrors
                  id={`${field.name}-messages`}
                  errors={field.state.meta.errors}
                />
              </div>
            )}
          </form.Field>

          <form.Field name="password">
            {(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>{m.join_password_label()}</Label>
                <Input
                  id={field.name}
                  name={field.name}
                  type="password"
                  autoComplete="new-password"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-invalid={field.state.meta.errors.length > 0}
                  aria-describedby={`${field.name}-messages`}
                />
                <FieldErrors
                  id={`${field.name}-messages`}
                  errors={field.state.meta.errors}
                >
                  {field.state.meta.errors.length === 0 ? (
                    <p className="text-muted-foreground text-xs">
                      {m.join_password_hint()}
                    </p>
                  ) : null}
                </FieldErrors>
              </div>
            )}
          </form.Field>

          <Button
            type="submit"
            className="w-full"
            disabled={redeemMutation.isPending || failure?.canRetry === false}
          >
            {redeemMutation.isPending ? <Spinner /> : null}
            {redeemMutation.isPending
              ? m.join_submitting()
              : outcome?.kind === 'retryable-failure'
                ? m.redemption_try_again()
                : m.join_submit()}
          </Button>
        </form>
      )}
    </RedemptionCard>
  );
}

const REVIEW_LINK_CLASS =
  'inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline';

/** The authenticated review of the whole offer; signing in returns to it. */
function SignedInReviewLink({
  churchInvitationId,
  ministryInvitationId,
}: SignedInReviewLinkProps) {
  if (ministryInvitationId === undefined) {
    return (
      <Link
        to="/app/invitations/church/$invitationId/review"
        params={{ invitationId: churchInvitationId }}
        className={REVIEW_LINK_CLASS}
      >
        {m.join_sign_in_to_accept()}
      </Link>
    );
  }
  return (
    <Link
      to="/app/invitations/ministry/$invitationId"
      params={{ invitationId: ministryInvitationId }}
      className={REVIEW_LINK_CLASS}
    >
      {m.join_sign_in_to_review()}
    </Link>
  );
}

function SignedInReviewPrompt(props: SignedInReviewLinkProps) {
  return (
    <p className="text-center text-muted-foreground text-sm">
      {m.join_has_account()} <SignedInReviewLink {...props} />
    </p>
  );
}

function InvitationSummary({ preview }: InvitationSummaryProps) {
  const { inviterName } = preview;
  const accessLevel = CHURCH_ACCESS_LABELS[preview.churchAccessLevel]();
  return (
    <div className="space-y-1.5 border-border border-b pb-4">
      <DocumentTitle name={m.join_title({ churchName: preview.churchName })} />
      <h1 className="text-balance font-semibold text-2xl tracking-tight">
        {m.join_title({ churchName: preview.churchName })}
      </h1>
      <p className="text-pretty text-muted-foreground text-sm">
        {inviterName
          ? m.join_church_access_by({ name: inviterName, accessLevel })
          : m.join_church_access({ accessLevel })}
      </p>
      {preview.ministries.map((ministry) => (
        <div key={ministry.invitationId} className="space-y-0.5 text-sm">
          <p className="text-pretty">
            {m.join_ministry_access({
              ministryName: ministry.name,
              accessLevel:
                MINISTRY_ACCESS_LABELS[ministry.ministryAccessLevel](),
            })}
          </p>
          {ministry.roleNames.length > 0 ? (
            <p className="text-muted-foreground">
              {m.join_ministry_roles({ roles: ministry.roleNames.join(', ') })}
            </p>
          ) : null}
        </div>
      ))}
      <p className="text-muted-foreground text-xs">
        {m.join_expires({
          relative: formatRelative({
            instant: parseInstant({ value: preview.expiresAt }),
            timeZone: 'UTC',
            locale: getLocale(),
          }),
        })}
      </p>
    </div>
  );
}

/** A field's messages, in one element its input names as its description. */
function FieldErrors({ id, errors, children }: FieldErrorsProps) {
  return (
    <div id={id} className="space-y-2 empty:hidden">
      {errors.map((error) => (
        <p key={error?.message} className="text-destructive text-xs">
          {error?.message}
        </p>
      ))}
      {children}
    </div>
  );
}

function Notice({
  title,
  description,
  titleAs: Title = 'p',
  children,
}: NoticeProps) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/8 px-4 py-3"
    >
      <CircleAlert className="mt-0.5 size-5 shrink-0 text-destructive" />
      <div className="space-y-1 text-sm">
        <Title className="font-medium">{title}</Title>
        {description ? (
          <p className="text-muted-foreground">{description}</p>
        ) : null}
        {children}
      </div>
    </div>
  );
}

function UnavailableNotice() {
  return (
    <Notice
      // The notice is all there is on the page, so it names it.
      titleAs="h1"
      title={m.redemption_failure_unavailable_title()}
      description={m.redemption_failure_unavailable_description()}
    >
      <DocumentTitle
        name={m.redemption_failure_unavailable_title()}
        rank="state"
      />
      <Link
        to="/login"
        className={buttonVariants({
          variant: 'outline',
          className: 'mt-2 min-h-11',
        })}
      >
        {m.join_log_in()}
      </Link>
    </Notice>
  );
}
