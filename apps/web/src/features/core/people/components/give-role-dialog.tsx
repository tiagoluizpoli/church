import { m } from '@church/i18n/messages';
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Ban } from 'lucide-react';
import { type KeyboardEvent, useId, useState } from 'react';
import { toast } from 'sonner';
import './give-role-dialog.css';
// The described options' look, shared with the Ministry place's level.
import '@/shared/ministry-membership/ministry-place-fields.css';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Spinner } from '@/components/ui/spinner';
import {
  CHURCH_ROLES,
  isChurchRole,
} from '@/features/core/people/components/access-roles';
import type {
  ChurchRole,
  ChurchRoleReasonInput,
  GiveRoleDialogProps,
  PersonAccessPanelProps,
  PlaceChoiceProps,
  RoleOption,
  RoleOptionCardProps,
  RoleOptionsInput,
} from '@/features/core/people/components/person-access-tab.types';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import {
  readMembershipRefusal,
  useMembershipChange,
} from '@/shared/ministry-membership/use-membership-change';
import { peopleApi } from '@/utils/api-instances';

const OPTION_CARD =
  'place-level give-role-option flex cursor-pointer gap-3 rounded-lg border p-3 font-normal';

/**
 * Space picks the focused radio. Base UI 1.3.0 drops it inside a group (#1655), and the arrows can't
 * reach the only role that can be given.
 */
function pickOnSpace(event: KeyboardEvent<HTMLElement>) {
  if (event.key === ' ') event.currentTarget.click();
}

/** The reason a Church-wide role can't be given to this person, or nothing when it can. */
function churchRoleReason({
  role,
  person,
  access,
}: ChurchRoleReasonInput): string | undefined {
  const { isSelf, isOwner, roles, givableRoles } = access;
  if (givableRoles.includes(role)) return undefined;
  if (roles.some((held) => held.role === role)) {
    return isSelf
      ? m.person_access_reason_held_self()
      : m.person_access_reason_held({ name: person.name });
  }
  if (isSelf) return m.person_access_reason_self();
  return isOwner && role === 'admin'
    ? m.person_access_reason_is_owner()
    : m.person_access_reason_owner_only();
}

function leaderReason({ person }: PersonAccessPanelProps): string | undefined {
  const { ministries } = person;
  if (ministries.length === 0) return m.person_access_reason_no_ministry();
  return ministries.every((card) => card.ministryAccessLevel === 'leader')
    ? m.person_access_reason_leads_all()
    : undefined;
}

/** Every role somebody can give, the ones this viewer can't with the reason; Responsável is never listed. */
function roleOptions({
  schedulingOff,
  ...panel
}: RoleOptionsInput): RoleOption[] {
  const churchWide = Object.keys(CHURCH_ROLES)
    .filter(isChurchRole)
    .map((id) => ({
      id,
      name: CHURCH_ROLES[id].name(),
      module: CHURCH_ROLES[id].module(),
      allows: CHURCH_ROLES[id].allows(),
      reason: churchRoleReason({ ...panel, role: id }),
    }));
  return [
    ...churchWide,
    {
      id: 'leader',
      name: m.ministry_access_level_leader(),
      module: m.access_role_module_core(),
      allows: schedulingOff
        ? m.access_role_leader_allows_scheduling_off()
        : m.access_role_leader_allows(),
      reason: leaderReason(panel),
    },
  ];
}

function RoleOptionCard({ option, addToMinistryOf }: RoleOptionCardProps) {
  const id = useId();
  const { reason } = option;
  return (
    <div className="space-y-1">
      <Label
        data-unavailable={reason ? '' : undefined}
        className={`${OPTION_CARD} items-start`}
      >
        <RadioGroupItem
          value={option.id}
          disabled={Boolean(reason)}
          onKeyDown={pickOnSpace}
          className="mt-0.5"
          aria-labelledby={`${id}-name`}
          aria-describedby={`${id}-allows${reason ? ` ${id}-reason` : ''}`}
        />
        <span className="min-w-0 flex-1 space-y-0.5">
          <span className="flex items-baseline justify-between gap-2">
            <span id={`${id}-name`} className="font-medium">
              {option.name}
            </span>
            <span className="text-muted-foreground text-xs">
              {option.module}
            </span>
          </span>
          <span
            id={`${id}-allows`}
            className="block text-muted-foreground text-xs leading-snug"
          >
            {option.allows}
          </span>
          {reason ? (
            <span
              id={`${id}-reason`}
              className="flex items-center gap-1 font-medium text-xs"
            >
              <Ban aria-hidden="true" className="size-3.5 shrink-0" />
              {reason}
            </span>
          ) : null}
        </span>
      </Label>
      {addToMinistryOf ? (
        <Link
          to="/app/people/$memberId"
          params={{ memberId: addToMinistryOf }}
          className="inline-flex min-h-11 items-center text-sm underline underline-offset-2 md:min-h-0"
        >
          {m.people_add_to_ministry_open()}
        </Link>
      ) : null}
    </div>
  );
}

/** Where a Ministry role applies: only the Ministries the person belongs to. */
function PlaceChoice({ ministries, value, onChange }: PlaceChoiceProps) {
  const id = useId();
  return (
    <RadioGroup
      aria-label={m.person_access_give_place_legend()}
      value={value}
      onValueChange={(next) => onChange(String(next))}
      className="give-role-places"
    >
      {ministries.map((card) => {
        const leads = card.ministryAccessLevel === 'leader';
        const nameId = `${id}-${card.ministryId}`;
        return (
          <Label
            key={card.ministryId}
            data-unavailable={leads ? '' : undefined}
            className={`${OPTION_CARD} items-center`}
          >
            <RadioGroupItem
              value={card.ministryId}
              disabled={leads}
              onKeyDown={pickOnSpace}
              aria-labelledby={nameId}
              aria-describedby={leads ? `${nameId}-reason` : undefined}
            />
            <span className="min-w-0 space-y-0.5">
              <span id={nameId} className="block font-medium">
                {card.ministryName}
              </span>
              {leads ? (
                <span
                  id={`${nameId}-reason`}
                  className="block text-muted-foreground text-xs"
                >
                  {m.person_access_give_leads_here()}
                </span>
              ) : null}
            </span>
          </Label>
        );
      })}
    </RadioGroup>
  );
}

/**
 * Dar perfil: the role on the left, where it applies on the right. A Church-wide role is given here;
 * Líder do ministério goes on in the change-level dialog, with its own steps.
 */
export function GiveRoleDialog({
  person,
  access,
  initialMinistryId,
  open,
  onOpenChange,
  onLead,
}: GiveRoleDialogProps) {
  const { id: memberId, name, ministries } = person;
  const { isSelf } = access;
  const legendId = useId();
  const { refresh, closeIfStale } = useMembershipChange({ memberId });
  const [picked, setPicked] = useState<string>(
    initialMinistryId ? 'leader' : '',
  );
  const [ministryId, setMinistryId] = useState(initialMinistryId ?? '');
  const [failure, setFailure] = useState<string>();
  const close = () => onOpenChange(false);

  const schedulingOff = useModuleOff({ module: 'scheduling' });
  const options = roleOptions({ person, access, schedulingOff });
  // A refresh behind the open dialog can close off what was picked.
  const option = options.find(({ id, reason }) => id === picked && !reason);
  const volunteersIn = ministries.filter(
    (card) => card.ministryAccessLevel === 'volunteer',
  );
  const onlyPlace = volunteersIn.length === 1 ? volunteersIn[0] : undefined;
  const place =
    volunteersIn.find((card) => card.ministryId === ministryId) ?? onlyPlace;

  const give = useMutation({
    mutationFn: (role: ChurchRole) =>
      peopleApi.grantAccessRole(memberId, { role, ministryId: null }),
    onSuccess: async ({ changed }, role) => {
      toast.success(
        changed
          ? m.person_access_given_toast({
              name,
              role: CHURCH_ROLES[role].name(),
            })
          : m.people_access_already_changed_toast({ name }),
      );
      close();
      await refresh();
    },
    onError: async (error) => {
      const { code } = readMembershipRefusal(error);
      if (await closeIfStale({ code, close })) return;
      setFailure(m.people_access_failed());
    },
  });

  const submit = () => {
    if (!option || give.isPending) return;
    if (option.id !== 'leader') {
      give.mutate(option.id);
    } else if (place) {
      onLead(place);
    }
  };
  const ready = option?.id === 'leader' ? Boolean(place) : Boolean(option);

  return (
    <ResponsiveFormSurface
      open={open}
      onOpenChange={onOpenChange}
      title={
        isSelf
          ? m.person_access_give_title_self()
          : m.person_access_give_title({ name })
      }
      description={
        isSelf
          ? m.person_access_give_description_self()
          : m.person_access_give_description()
      }
      wide
      closeDisabled={give.isPending}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={close}
            disabled={give.isPending}
          >
            {m.people_access_cancel()}
          </Button>
          <Button
            type="button"
            disabled={!ready || give.isPending}
            onClick={submit}
          >
            {give.isPending ? <Spinner /> : null}
            {give.isPending
              ? m.people_access_saving()
              : option?.id === 'leader'
                ? m.person_access_give_continue()
                : m.person_access_give()}
          </Button>
        </>
      }
    >
      {/* The phone drawer's header has no bottom gap: keep the first field off the description. */}
      <div className="give-role-columns max-md:pt-3">
        <div className="space-y-2">
          <p id={legendId} className="font-medium text-sm">
            {m.person_access_give_role_legend()}
          </p>
          <RadioGroup
            aria-labelledby={legendId}
            value={option?.id ?? ''}
            onValueChange={(next) => {
              setPicked(String(next));
              setFailure(undefined);
            }}
          >
            {options.map((entry) => (
              <RoleOptionCard
                key={entry.id}
                option={entry}
                addToMinistryOf={
                  entry.id === 'leader' && ministries.length === 0
                    ? memberId
                    : undefined
                }
              />
            ))}
          </RadioGroup>
        </div>
        <div className="give-role-place space-y-2">
          <p className="font-medium text-sm">
            {m.person_access_give_place_legend()}
          </p>
          {!option ? (
            <p className="rounded-lg border border-dashed p-4 text-center text-muted-foreground text-sm">
              {m.person_access_give_pick_role()}
            </p>
          ) : option.id === 'leader' ? (
            <PlaceChoice
              ministries={ministries}
              value={place?.ministryId ?? ''}
              onChange={setMinistryId}
            />
          ) : (
            <div className="space-y-0.5 rounded-lg border p-3 text-sm">
              <p className="font-medium">
                {m.person_access_give_whole_church()}
              </p>
              <p className="text-muted-foreground text-xs">
                {m.person_access_give_whole_church_hint()}
              </p>
            </div>
          )}
          {failure ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{failure}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      </div>
    </ResponsiveFormSurface>
  );
}
