import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import './invite-dialog.css';
import type {
  AccessLevel,
  FieldErrors,
  InviteAs,
  InviteAsChoiceProps,
  InviteDialogProps,
  NewTabLinkProps,
  RefusalBody,
  RefusalLinkProps,
  RefusalMessageInput,
} from './invite-dialog.types';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Spinner } from '@/components/ui/spinner';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { INVITATIONS_QUERY_KEY } from '@/shared/invitations/invitations-query-key';
import { MinistryPlaceFields } from '@/shared/ministry-membership/ministry-place-fields';
import { PEOPLE_QUERY_KEY } from '@/shared/people/people-query-keys';
import { useMinistryList } from '@/shared/queries/ministry-queries';
import { formatInstantOf } from '@/shared/utils/church-time';
import { adminApi, invitationsApi } from '@/utils/api-instances';

// Same shape check as the server's; the server stays authoritative.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const REFUSAL_MESSAGES: Record<string, () => string> = {
  INVITEE_ALREADY_MINISTRY_MEMBER: m.error_invitee_already_ministry_member,
  INVITEE_ALREADY_CHURCH_MEMBER: m.error_invitee_already_church_member,
  ADD_CHURCH_MEMBER_INSTEAD: m.error_add_church_member_instead,
  PENDING_CHURCH_INVITATION_EXISTS: m.error_pending_church_invitation_exists,
  INVALID_INVITATION_ROLE: m.error_invalid_invitation_role,
  INSUFFICIENT_INVITATION_AUTHORITY: m.error_insufficient_invitation_authority,
  NOT_FOUND: m.error_ministry_not_found,
};

function refusalMessage({ error, timeZone }: RefusalMessageInput): string {
  const body = isAxiosError<RefusalBody>(error)
    ? error.response?.data
    : undefined;
  if (body?.error === 'PENDING_MINISTRY_INVITATION_EXISTS') {
    const createdAt = body.existingInvitation?.createdAt;
    return createdAt
      ? m.invitations_invite_already_invited({
          date: formatInstantOf({ value: createdAt, timeZone }),
        })
      : m.error_pending_ministry_invitation_exists();
  }
  if (body?.reason === 'INVITATION_ROLE_REQUIRED') {
    return m.error_validation_invitation_role_required();
  }
  const known = body?.error ? REFUSAL_MESSAGES[body.error] : undefined;
  return known ? known() : m.invitations_invite_failed();
}

/** A link that keeps the half-filled form open in this tab. */
function NewTabLink({ href, label }: NewTabLinkProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className="font-medium underline underline-offset-4"
    >
      {label} <span className="sr-only">{m.invitations_invite_new_tab()}</span>
    </a>
  );
}

/** Where the person is who is here already, or where a leader adds them from. */
function RefusalLink({ code, email, ministryId }: RefusalLinkProps) {
  if (code === 'ADD_CHURCH_MEMBER_INSTEAD') {
    return (
      <NewTabLink
        href={`/app/ministries/${ministryId}/members`}
        label={m.invitations_refusal_open_members()}
      />
    );
  }
  if (
    code !== 'INVITEE_ALREADY_CHURCH_MEMBER' &&
    code !== 'INVITEE_ALREADY_MINISTRY_MEMBER'
  ) {
    return null;
  }
  return (
    <NewTabLink
      href={`/app/people?search=${encodeURIComponent(email)}`}
      label={m.invitations_refusal_open_people()}
    />
  );
}

const INVITE_AS_LABELS: Record<InviteAs, () => string> = {
  volunteer: m.invitations_invite_as_volunteer,
  leader: m.invitations_invite_as_leader,
  admin: m.invitations_invite_as_admin,
};

const INVITE_AS_HINTS: Record<InviteAs, () => string> = {
  volunteer: m.invitations_invite_as_volunteer_hint,
  leader: m.invitations_invite_as_leader_hint,
  admin: m.invitations_invite_as_admin_hint,
};

/** While Scheduling is off in the Church: no word on schedules. */
const INVITE_AS_HINTS_SCHEDULING_OFF: typeof INVITE_AS_HINTS = {
  ...INVITE_AS_HINTS,
  volunteer: m.ministry_add_member_volunteer_hint_scheduling_off,
  leader: m.invitations_invite_as_leader_hint_scheduling_off,
};

/** "Entra como": each way into the Church as a described option, like the Ministry place's level. */
function InviteAsChoice({ options, value, onChange }: InviteAsChoiceProps) {
  const id = useId();
  const hints = useModuleOff({ module: 'scheduling' })
    ? INVITE_AS_HINTS_SCHEDULING_OFF
    : INVITE_AS_HINTS;
  return (
    <fieldset className="place-levels space-y-2">
      <legend id={`${id}-legend`} className="mb-2 font-medium text-sm">
        {m.invitations_invite_as_label()}
      </legend>
      <RadioGroup
        value={value}
        aria-labelledby={`${id}-legend`}
        onValueChange={(next) => {
          const choice = options.find((option) => option === next);
          if (choice) onChange(choice);
        }}
        className="place-level-options"
      >
        {options.map((option) => (
          <Label
            key={option}
            className="place-level flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal"
          >
            <RadioGroupItem
              value={option}
              className="mt-0.5"
              aria-labelledby={`${id}-${option}-name`}
              aria-describedby={`${id}-${option}-hint`}
            />
            <span className="space-y-0.5">
              <span id={`${id}-${option}-name`} className="block font-medium">
                {INVITE_AS_LABELS[option]()}
              </span>
              <span
                id={`${id}-${option}-hint`}
                className="block text-muted-foreground text-xs leading-snug"
              >
                {hints[option]()}
              </span>
            </span>
          </Label>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

/**
 * Invite someone into the Church: as a Volunteer or leader of a Ministry, or
 * (admins only) as an Admin by email alone. Admins choose how they join;
 * leaders invite Volunteers only.
 * A failed send keeps every input for a retry.
 */
export function InviteDialog({
  initialMinistryId,
  secondary = false,
  onSuccess,
}: InviteDialogProps = {}) {
  const ministryOnly = initialMinistryId !== undefined;
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const { churchTimezone } = useTimezone();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  // A dialog opened on a page being left would vanish with it (#1914). On a
  // first load there is no resolved location yet, and nothing to leave.
  const leaving = useRouterState({
    select: ({ location, resolvedLocation }) =>
      resolvedLocation !== undefined &&
      resolvedLocation.pathname !== location.pathname,
  });
  const ministriesQuery = useMinistryList({ enabled: open });
  const ministries = ministriesQuery.data?.ministries ?? [];

  const [email, setEmail] = useState('');
  const [ministryId, setMinistryId] = useState(initialMinistryId ?? '');
  const [inviteAs, setInviteAs] = useState<InviteAs>('volunteer');
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const [refusalCode, setRefusalCode] = useState<string>();
  const [pending, setPending] = useState(false);
  // Bumped by each send the form refuses, so focus follows even a repeat refusal.
  const [refusedSends, setRefusedSends] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);

  // The first invalid field takes focus, scrolling a phone drawer to what needs fixing.
  useEffect(() => {
    if (refusedSends === 0) return;
    const invalid = formRef.current?.querySelector('[aria-invalid="true"]');
    const target =
      invalid instanceof HTMLFieldSetElement
        ? // The Roles: their first chip, not "Selecionar todas".
          invalid.querySelector<HTMLElement>('[role="checkbox"]')
        : invalid;
    if (target instanceof HTMLElement) target.focus();
  }, [refusedSends]);

  // A refusal lands under the fields; on a phone that can be below the fold.
  useEffect(() => {
    if (!formError) return;
    formRef.current
      ?.querySelector('[role="alert"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [formError]);

  const formId = useId();
  const emailId = useId();
  const emailErrorId = useId();

  // Each offer is asked about as made; with no Ministry chosen yet, with none.
  const offersAdmin = access.can({
    permission: 'core:invitations.change',
    record: { churchId, ministryId: null, ministryAccessLevel: null },
  });
  const offersLeader = access.can({
    permission: 'core:invitations.change',
    record: {
      churchId,
      ministryId: ministryId || null,
      ministryAccessLevel: 'leader',
    },
  });
  const createsMinistries = access.can({
    permission: 'core:ministries.change',
    record: { churchId },
  });
  const inviteAsOptions: InviteAs[] = [
    'volunteer',
    ...(offersLeader ? (['leader'] as const) : []),
    ...(!ministryOnly && offersAdmin ? (['admin'] as const) : []),
  ];

  // Who can't invite outside a Ministry, with exactly one, never has to pick it.
  const onlyMinistry =
    !offersAdmin && ministries.length === 1 ? ministries[0] : undefined;
  useEffect(() => {
    if (onlyMinistry && !ministryId) setMinistryId(onlyMinistry.id);
  }, [onlyMinistry, ministryId]);

  const asAdmin = !ministryOnly && offersAdmin && inviteAs === 'admin';
  const level: AccessLevel =
    offersLeader && inviteAs === 'leader' ? 'leader' : 'volunteer';

  const reset = () => {
    setEmail('');
    setMinistryId('');
    setInviteAs('volunteer');
    setRoleIds([]);
    setErrors({});
    setFormError(undefined);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const next: FieldErrors = {};
    if (!EMAIL_PATTERN.test(email.trim())) {
      next.email = m.invitations_invite_email_invalid();
    }
    if (!asAdmin && !ministryId) {
      next.ministry = m.invitations_invite_ministry_required();
    }
    if (!asAdmin && ministryId && level === 'volunteer' && !roleIds.length) {
      next.roles = m.error_validation_invitation_role_required();
    }
    setErrors(next);
    setFormError(undefined);
    if (Object.keys(next).length > 0) {
      setRefusedSends((count) => count + 1);
      return;
    }

    setPending(true);
    try {
      const trimmed = email.trim();
      if (asAdmin) {
        const { outcome } = await invitationsApi.mintAdminInvitation({
          email: trimmed,
        });
        toast.success(
          outcome === 'upgraded'
            ? m.invitations_invite_upgraded_toast({ email: trimmed })
            : m.invitations_invite_sent_toast({ email: trimmed }),
        );
      } else {
        await adminApi.mintMinistryInvitation(ministryId, {
          email: trimmed,
          ministryAccessLevel: level,
          roleIds: [...new Set(roleIds)],
        });
        toast.success(m.invitations_invite_sent_toast({ email: trimmed }));
      }
      setOpen(false);
      reset();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: INVITATIONS_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: PEOPLE_QUERY_KEY }),
      ]);
      onSuccess?.();
    } catch (error) {
      setFormError(refusalMessage({ error, timeZone: churchTimezone }));
      setRefusalCode(
        isAxiosError<RefusalBody>(error)
          ? error.response?.data?.error
          : undefined,
      );
    } finally {
      setPending(false);
    }
  };

  const isMobile = useMediaQuery('(max-width: 767px)');
  const failure = formError ? (
    <Alert variant="destructive">
      <AlertDescription>
        {formError}{' '}
        <RefusalLink
          code={refusalCode}
          email={email.trim()}
          ministryId={ministryId}
        />
      </AlertDescription>
    </Alert>
  ) : null;
  const noMinistry =
    !asAdmin && ministriesQuery.isSuccess && ministries.length === 0;
  // The failed-list alert (with retry) replaces the Ministry field, so a send has nothing to fix.
  const ministriesFailed = !asAdmin && ministriesQuery.isError;

  return (
    <>
      <Button
        type="button"
        variant={secondary ? 'outline' : 'default'}
        size={isMobile ? 'touch' : 'default'}
        disabled={leaving}
        onClick={() => {
          if (
            initialMinistryId !== undefined &&
            initialMinistryId !== ministryId
          ) {
            setMinistryId(initialMinistryId);
            // Roles belong to one Ministry; never carry them over.
            setRoleIds([]);
          }
          setOpen(true);
        }}
      >
        {m.invitations_invite_open()}
      </Button>
      <ResponsiveFormSurface
        open={open}
        onOpenChange={(next) => {
          if (pending) return;
          setOpen(next);
        }}
        title={m.invitations_invite_title()}
        description={
          offersLeader
            ? m.invitations_invite_description()
            : m.invitations_invite_description_volunteers()
        }
        wide
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              {m.invitations_invite_cancel()}
            </Button>
            <Button
              type="submit"
              form={formId}
              disabled={pending || noMinistry || ministriesFailed}
            >
              {pending ? <Spinner /> : null}
              {pending
                ? m.invitations_invite_submitting()
                : m.invitations_invite_submit()}
            </Button>
          </>
        }
      >
        {/* The phone drawer's header has no bottom gap: keep the first field off the description. */}
        <form
          ref={formRef}
          id={formId}
          className="space-y-5 max-md:pt-3"
          noValidate
          onSubmit={submit}
        >
          <div className="invite-email space-y-2">
            <Label htmlFor={emailId} className="font-medium text-sm">
              {m.invitations_invite_email_label()}
            </Label>
            <Input
              id={emailId}
              type="email"
              autoComplete="off"
              autoFocus
              value={email}
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? emailErrorId : undefined}
              onChange={(event) => setEmail(event.target.value)}
            />
            {errors.email ? (
              <p id={emailErrorId} className="text-destructive text-xs">
                {errors.email}
              </p>
            ) : null}
          </div>

          {inviteAsOptions.length > 1 ? (
            <InviteAsChoice
              options={inviteAsOptions}
              value={inviteAs}
              onChange={(next) => {
                setInviteAs(next);
                // An Admin offer carries no Ministry or Roles; never send stale ones.
                if (next === 'admin') {
                  setMinistryId('');
                  setRoleIds([]);
                  setErrors((current) => ({ email: current.email }));
                }
              }}
            />
          ) : null}

          {asAdmin ? (
            failure
          ) : ministriesQuery.isError ? (
            <Alert variant="destructive">
              <AlertDescription className="flex items-center gap-3">
                <span>{m.invitations_invite_options_failed()}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => ministriesQuery.refetch()}
                >
                  {m.invitations_retry()}
                </Button>
              </AlertDescription>
            </Alert>
          ) : noMinistry ? (
            <p className="text-muted-foreground text-sm">
              {m.invitations_invite_no_ministry()}{' '}
              {createsMinistries ? (
                <NewTabLink
                  href="/app/ministries"
                  label={m.invitations_invite_create_ministry()}
                />
              ) : null}
            </p>
          ) : (
            <MinistryPlaceFields
              ministryId={ministryId}
              ministry={{
                options: ministries,
                label: m.invitations_invite_ministry_label(),
                fixed: onlyMinistry !== undefined,
                placeholder: m.invitations_invite_ministry_placeholder(),
                error: errors.ministry,
                onChange: (value) => {
                  setMinistryId(value);
                  // Roles belong to one Ministry; never carry them over.
                  setRoleIds([]);
                  setErrors((current) => ({
                    ...current,
                    ministry: undefined,
                    roles: undefined,
                  }));
                },
              }}
              level={
                offersLeader
                  ? { mode: 'held', value: level }
                  : { mode: 'announce', value: 'volunteer' }
              }
              roles={{
                value: roleIds,
                onChange: (next) => {
                  setErrors((current) => ({ ...current, roles: undefined }));
                  setRoleIds(next);
                },
                error: errors.roles,
                emptyAction: (
                  <NewTabLink
                    href={`/app/ministries/${ministryId}/roles`}
                    label={m.invitations_invite_add_role()}
                  />
                ),
              }}
            >
              {failure}
            </MinistryPlaceFields>
          )}
        </form>
      </ResponsiveFormSurface>
    </>
  );
}
