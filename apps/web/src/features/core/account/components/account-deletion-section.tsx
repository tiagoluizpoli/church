import { m } from '@church/i18n/messages';
import { formatInstant, parseInstant } from '@lunalabs/time';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { ArrowRight, CircleAlert, Mail, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { z } from 'zod';
import type {
  AccountDeletionRefusal,
  AccountDeletionSectionProps,
  ChurchConsequencesProps,
  DeletionBlockedProps,
  DeletionConfirmFormProps,
  DeletionConsequencesProps,
  DescribeDeleteErrorInput,
  RefusalLineProps,
} from './account-page.types';
import { Button } from '@/components/ui/button';
import { FormControlSizeProvider } from '@/components/ui/form-control-size';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { useMediaQuery } from '@/hooks/use-media-query';
import type { GetAccountDeletion200 } from '@/infrastructure/api/churchAPI.schemas';
import { cn } from '@/lib/utils';
import { RetryAlert } from '@/shared/components/retry-alert';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import { accountPhotoQuery } from '@/shared/utils/account-photo-query';
import { CROSS_CHURCH_LINK_SEARCH_PARAM } from '@/shared/utils/cross-church-link';
import { requestErrorCode } from '@/shared/utils/request-error-message';
import { accountApi } from '@/utils/api-instances';

const ACCOUNT_DELETION_QUERY_KEY = ['account', 'deletion'] as const;

const MOBILE_QUERY = '(max-width: 767px)';
/** Checked as Volunteer Transfer checks it: shorter can't be a password. */
const MIN_PASSWORD_LENGTH = 8;
const SHIFTS_SHOWN_FIRST = 5;
const TITLE_ID = 'account-delete-title';
const ERROR_ID = 'account-delete-error';

const REFUSED = 'ACCOUNT_DELETION_REFUSED';
const TRY_AGAIN = 'ACCOUNT_DELETION_TRY_AGAIN';
const RATE_LIMITED = 'RATE_LIMITED';

/** The refusals a 409 names; the body is the server's, so it is checked, not trusted. */
const refusedBodySchema = z.object({
  refusals: z.array(
    z.object({
      module: z.string(),
      reason: z.string(),
      churchId: z.string().nullable(),
      churchName: z.string().nullable(),
    }),
  ),
});

/** Spec #1545 §9: what is deleted, what stays, then the password and the word. */
export function AccountDeletionSection({
  userId,
  onDeleted,
}: AccountDeletionSectionProps) {
  const queryClient = useQueryClient();
  const isMobile = useMediaQuery(MOBILE_QUERY);
  // The photo is named only for who has one.
  const hasPhoto = Boolean(
    useQuery(accountPhotoQuery({ userId })).data?.photoUrl,
  );
  const [changedSinceOpened, setChangedSinceOpened] = useState(false);
  const [open, setOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement>(null);
  const openedRef = useRef<HTMLHeadingElement>(null);
  const query = useQuery({
    queryKey: ACCOUNT_DELETION_QUERY_KEY,
    queryFn: () => accountApi.getAccountDeletion(),
    meta: { showsOwnError: true },
  });

  const readAgain = () => {
    void queryClient.invalidateQueries({
      queryKey: ACCOUNT_DELETION_QUERY_KEY,
    });
  };

  const onRefused = (refusals: AccountDeletionRefusal[]) => {
    setChangedSinceOpened(true);
    queryClient.setQueryData<GetAccountDeletion200>(
      ACCOUNT_DELETION_QUERY_KEY,
      (current) => (current ? { ...current, refusals } : current),
    );
  };

  // Rendered at once, so focus has somewhere to land.
  const openForm = () => {
    flushSync(() => setOpen(true));
    openedRef.current?.focus();
  };
  // Closing unmounts the form, so the password and the word are gone with it.
  const closeForm = () => {
    flushSync(() => setOpen(false));
    openerRef.current?.focus();
  };

  return (
    <FormControlSizeProvider size={isMobile ? 'touch' : 'default'}>
      <section
        aria-labelledby={TITLE_ID}
        className="surface-panel workspace-panel-lg space-y-5"
      >
        <div className="workspace-section-header">
          <h2 id={TITLE_ID} className="workspace-section-title">
            {m.account_delete_title()}
          </h2>
          {/* Blocked, there is nothing to confirm: the refusal says what comes first. */}
          {query.data?.refusals.length ? null : (
            <p className="workspace-section-description">
              {hasPhoto
                ? m.account_delete_description_photo()
                : m.account_delete_description()}
            </p>
          )}
        </div>
        {query.isPending ? (
          <Pending label={m.account_delete_loading()}>
            <Skeleton className="radius-control h-11 w-44 md:h-7" />
          </Pending>
        ) : !query.data ? (
          // Only a first read that failed: a later one keeps what was shown,
          // and whatever the person typed.
          <RetryAlert
            message={m.account_delete_load_error()}
            testId="account-delete-load-error"
            disabled={query.isFetching}
            onRetry={() => query.refetch()}
          />
        ) : query.data.refusals.length > 0 ? (
          <DeletionBlocked
            refusals={query.data.refusals}
            privacyEmail={query.data.privacyEmail}
            changedSinceOpened={changedSinceOpened}
          />
        ) : open ? (
          <>
            <DeletionConsequences
              consequences={query.data}
              headingRef={openedRef}
            />
            <DeletionConfirmForm
              onDeleted={onDeleted}
              onRefused={onRefused}
              onChanged={readAgain}
              onClose={closeForm}
            />
          </>
        ) : (
          <Button
            ref={openerRef}
            type="button"
            variant="destructive"
            onClick={openForm}
          >
            {m.account_delete_open()}
          </Button>
        )}
      </section>
    </FormControlSizeProvider>
  );
}

function DeletionBlocked({
  refusals,
  privacyEmail,
  changedSinceOpened,
}: DeletionBlockedProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The form, and the button that had focus, just gave way to this.
    if (changedSinceOpened) titleRef.current?.focus();
  }, [changedSinceOpened]);

  return (
    <div
      role={changedSinceOpened ? 'alert' : undefined}
      className="radius-surface flex items-start gap-3 bg-amber-500/8 p-4"
    >
      <TriangleAlert className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-500" />
      <div className="min-w-0 space-y-3">
        <div className="space-y-1">
          <h3
            ref={titleRef}
            tabIndex={-1}
            className="font-semibold text-sm outline-none"
          >
            {m.account_delete_blocked_title()}
          </h3>
          {changedSinceOpened ? (
            <p className="text-sm">{m.account_delete_blocked_changed()}</p>
          ) : null}
        </div>
        <ul className="space-y-3">
          {refusals.map((refusal) => (
            <li
              key={`${refusal.module}:${refusal.reason}:${refusal.churchId}`}
              className="space-y-1.5"
            >
              <RefusalLine refusal={refusal} privacyEmail={privacyEmail} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const LINK_CLASS =
  'radius-control -mx-1 inline-flex min-h-11 items-center gap-1.5 px-1 font-medium text-primary text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring md:min-h-0';

function RefusalLine({ refusal, privacyEmail }: RefusalLineProps) {
  const { reason, churchId, churchName } = refusal;
  if (reason === 'platform-operator') {
    return (
      <p className="text-sm">{m.account_delete_blocked_platform_operator()}</p>
    );
  }
  if (!churchId || !churchName) {
    return (
      <p className="text-sm">{m.account_delete_blocked_other_platform()}</p>
    );
  }
  if (reason === 'church-owner') {
    // A link that names its Church: the Active Church guard switches to it, asking first if another is open.
    const passOnHref = `/app/people?${CROSS_CHURCH_LINK_SEARCH_PARAM}=${encodeURIComponent(churchId)}`;
    return (
      <>
        <p className="text-sm">
          {m.account_delete_blocked_owner({ churchName })}
        </p>
        <a href={passOnHref} className={LINK_CLASS}>
          {m.account_delete_blocked_owner_link({ churchName })}
          <ArrowRight className="size-4 shrink-0" aria-hidden />
        </a>
      </>
    );
  }
  if (reason === 'sole-member-owner') {
    return (
      <>
        <p className="text-sm">
          {m.account_delete_blocked_sole_member({ churchName })}
        </p>
        <a href={`mailto:${privacyEmail}`} className={LINK_CLASS}>
          <Mail className="size-4 shrink-0" aria-hidden />
          {privacyEmail}
        </a>
      </>
    );
  }
  return (
    <p className="text-sm">{m.account_delete_blocked_other({ churchName })}</p>
  );
}

function DeletionConsequences({
  consequences,
  headingRef,
}: DeletionConsequencesProps) {
  const { churches } = consequences;
  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <section
          aria-labelledby="account-delete-churches"
          className="space-y-3"
        >
          <h3
            ref={headingRef}
            tabIndex={-1}
            id="account-delete-churches"
            className="font-semibold text-sm outline-none"
          >
            {m.account_delete_per_church_title()}
          </h3>
          {churches.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              {m.account_delete_no_church()}
            </p>
          ) : (
            <>
              <p className="text-muted-foreground text-sm">
                {m.account_delete_church_data()}
              </p>
              <ul className="space-y-3">
                {churches.map((church) => (
                  <li key={church.churchId} className="surface-subtle p-4">
                    <ChurchConsequences church={church} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        <section aria-labelledby="account-delete-stays" className="space-y-3">
          <h3 id="account-delete-stays" className="font-semibold text-sm">
            {m.account_delete_stays_title()}
          </h3>
          <ul className="list-disc space-y-2 ps-5 text-muted-foreground text-sm">
            <li>{m.account_delete_stays_past_service()}</li>
            <li>{m.account_delete_stays_logs()}</li>
            <li>{m.account_delete_stays_others_text()}</li>
            <li>{m.account_delete_stays_sent()}</li>
            <li>{m.account_delete_stays_backups()}</li>
            <li>{m.account_delete_stays_billing_details()}</li>
            <li>{m.account_delete_stays_invoices()}</li>
            <li>{m.account_delete_stays_return()}</li>
          </ul>
        </section>
      </div>
    </div>
  );
}

function ChurchConsequences({ church }: ChurchConsequencesProps) {
  const {
    churchName,
    timezone,
    endedMinistries,
    withdrawnAssignments,
    leaderlessMinistries,
  } = church;
  const [showsAll, setShowsAll] = useState(false);
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  const nothingHere =
    endedMinistries.length === 0 &&
    withdrawnAssignments.length === 0 &&
    leaderlessMinistries.length === 0;
  const shown = showsAll
    ? withdrawnAssignments
    : withdrawnAssignments.slice(0, SHIFTS_SHOWN_FIRST);
  const remaining = withdrawnAssignments.length - shown.length;
  return (
    <div className="space-y-3">
      <h4 className="font-semibold text-sm">{churchName}</h4>
      {nothingHere ? (
        <p className="text-muted-foreground text-sm">
          {schedulingOff
            ? m.account_delete_nothing_here_scheduling_off()
            : m.account_delete_nothing_here()}
        </p>
      ) : null}
      {endedMinistries.length > 0 ? (
        <div className="space-y-1">
          <p className="font-medium text-sm">
            {m.account_delete_ended_ministries()}
          </p>
          <ul className="list-disc ps-5 text-muted-foreground text-sm">
            {endedMinistries.map((ministryName) => (
              <li key={ministryName}>{ministryName}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {withdrawnAssignments.length > 0 ? (
        <div className="space-y-1">
          <p className="font-medium text-sm">
            {m.account_delete_withdrawn_assignments()}
          </p>
          <ul className="space-y-1 text-muted-foreground text-sm">
            {shown.map((assignment) => {
              const { assignmentId, eventName, shiftStart, roleName } =
                assignment;
              const instant = parseInstant({ value: shiftStart });
              const when = formatInstant({ instant, timeZone: timezone });
              return (
                <li key={assignmentId}>
                  {eventName} · <span className="tabular-nums">{when}</span> ·{' '}
                  {roleName}
                </li>
              );
            })}
          </ul>
          {remaining > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size={isMobile ? 'touch' : 'sm'}
              onClick={() => setShowsAll(true)}
            >
              {remaining === 1
                ? m.account_delete_more_shifts_one()
                : m.account_delete_more_shifts_other({ count: remaining })}
            </Button>
          ) : null}
        </div>
      ) : null}
      {leaderlessMinistries.map((ministryName) => (
        <p key={ministryName} className="flex items-start gap-2 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-500" />
          {m.account_delete_leaderless({ ministryName })}
        </p>
      ))}
    </div>
  );
}

function DeletionConfirmForm({
  onDeleted,
  onRefused,
  onChanged,
  onClose,
}: DeletionConfirmFormProps) {
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const [password, setPassword] = useState('');
  const [typedWord, setTypedWord] = useState('');
  const word = m.account_delete_confirm_word();

  const mutation = useMutation({
    mutationFn: () => accountApi.deleteAccount({ password }),
    onSuccess: async (outcome) => {
      if (outcome.kind === 'deleted') await onDeleted();
    },
    onError: (error) => {
      const code = requestErrorCode({ error });
      // Their Churches changed under them: show what deleting does now.
      if (code === TRY_AGAIN) {
        onChanged();
        return;
      }
      if (code !== REFUSED) return;
      const body = isAxiosError(error) ? error.response?.data : undefined;
      const parsed = refusedBodySchema.safeParse(body);
      if (parsed.success) onRefused(parsed.data.refusals);
      else onChanged();
    },
  });

  const wordMatches =
    typedWord.trim().toLocaleUpperCase() === word.toLocaleUpperCase();
  const ready = wordMatches && password.length >= MIN_PASSWORD_LENGTH;
  const mismatched = mutation.data?.kind === 'password-mismatch';
  const errorMessage = describeDeleteError({
    error: mutation.error,
    mismatched,
  });

  return (
    <form
      className="space-y-4 border-border border-t pt-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !mutation.isPending) mutation.mutate();
      }}
    >
      <p className="workspace-section-description">
        {m.account_delete_confirm_description({ word })}
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:max-w-2xl">
        <div className="space-y-2">
          <Label htmlFor="account-delete-password">
            {m.account_delete_password_label()}
          </Label>
          <Input
            id="account-delete-password"
            type="password"
            autoComplete="current-password"
            aria-invalid={mismatched || undefined}
            aria-describedby={errorMessage ? ERROR_ID : undefined}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="account-delete-word">
            {m.account_delete_confirm_label({ word })}
          </Label>
          <Input
            id="account-delete-word"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={typedWord}
            onChange={(event) => setTypedWord(event.target.value)}
          />
        </div>
      </div>
      {errorMessage ? (
        <div
          role="alert"
          className="radius-surface flex items-start gap-3 bg-destructive/8 p-4 lg:max-w-2xl"
        >
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-destructive" />
          <p id={ERROR_ID} className="text-sm">
            {errorMessage}
          </p>
        </div>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          type="button"
          variant="outline"
          className={cn(isMobile && 'w-full')}
          disabled={mutation.isPending}
          onClick={onClose}
        >
          {m.account_delete_cancel()}
        </Button>
        <Button
          type="submit"
          variant="destructive"
          className={cn(isMobile && 'w-full')}
          disabled={!ready || mutation.isPending}
        >
          {mutation.isPending ? <Spinner /> : null}
          {mutation.isPending
            ? m.account_delete_deleting()
            : m.account_delete_title()}
        </Button>
      </div>
    </form>
  );
}

function describeDeleteError({
  error,
  mismatched,
}: DescribeDeleteErrorInput): string | null {
  if (mismatched) return m.account_delete_password_mismatch();
  if (!error) return null;
  switch (requestErrorCode({ error })) {
    case REFUSED:
      // The section now shows why, in place of this form.
      return null;
    case TRY_AGAIN:
      return m.account_delete_try_again();
    case RATE_LIMITED:
      return m.account_delete_too_many_attempts();
    default:
      return m.account_delete_failed();
  }
}
