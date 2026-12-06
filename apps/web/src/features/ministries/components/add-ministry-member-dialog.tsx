import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import { Ban, Check, Search, UserPlus } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import './add-ministry-member-dialog.css';
import type {
  AddMemberLevel,
  AddMinistryMemberDialogProps,
  CandidateListProps,
  CandidateRowProps,
  InitialsProps,
  LevelOptionsProps,
  MinistryCandidate,
  PickedCardProps,
  RoleChipsProps,
} from './add-ministry-member-dialog.types';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Pending } from '@/components/ui/pending';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import {
  MINISTRY_MEMBERS_SEARCH_MAX_LENGTH,
  ministryMembersQueryKey,
  useMinistryCandidates,
} from '@/features/ministries/ministry-members-queries';
import { useMinistryRoles } from '@/features/ministries/role-queries';
import { showAddedToast } from '@/features/ministries/show-added-toast';
import { useMembershipChange } from '@/features/people/use-membership-change';
import { useMediaQuery } from '@/hooks/use-media-query';
import type { AddMinistryMember409 } from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { adminApi } from '@/utils/api-instances';
import { formatVolunteerInitials } from '@/utils/format-volunteer-initials';

const SEARCH_DEBOUNCE_MS = 300;
const LEVELS = ['volunteer', 'leader'] as const;

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

function levelLabel(level: AddMemberLevel): string {
  return level === 'leader'
    ? m.ministry_access_level_leader()
    : m.ministry_access_level_volunteer();
}

function levelHint(level: AddMemberLevel): string {
  return level === 'leader'
    ? m.ministry_add_member_leader_hint()
    : m.ministry_add_member_volunteer_hint();
}

/** The server's localized refusal, else a plain retry message. */
export function refusalMessage(error: unknown): string {
  const body = isAxiosError<Partial<AddMinistryMember409>>(error)
    ? error.response?.data
    : undefined;
  return body?.message ?? m.ministry_add_member_failed();
}

function Initials({ name }: InitialsProps) {
  return (
    <Avatar aria-hidden="true" className="size-9">
      <AvatarFallback className="font-medium text-xs">
        {formatVolunteerInitials({ volunteerName: name })}
      </AvatarFallback>
    </Avatar>
  );
}

/** Level as two described options, so "Líder do ministério" never reads as a Role called "Líder". */
export function LevelOptions({
  value,
  onChange,
  isChurchAdmin,
}: LevelOptionsProps) {
  const id = useId();
  if (!isChurchAdmin) {
    return (
      <p className="font-medium text-sm">
        {m.ministry_add_member_as_volunteer()}
      </p>
    );
  }
  return (
    <fieldset className="add-member-levels space-y-2">
      <legend className="mb-2 font-medium text-sm">
        {m.ministry_members_column_level()}
      </legend>
      <RadioGroup
        value={value}
        onValueChange={(next) => {
          const level = LEVELS.find((option) => option === next);
          if (level) onChange(level);
        }}
        className="add-member-level-options"
      >
        {LEVELS.map((level) => (
          <Label
            key={level}
            className="add-member-level flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal"
          >
            <RadioGroupItem
              value={level}
              className="mt-0.5"
              aria-labelledby={`${id}-${level}-name`}
              aria-describedby={`${id}-${level}-hint`}
            />
            <span className="space-y-0.5">
              <span id={`${id}-${level}-name`} className="block font-medium">
                {levelLabel(level)}
              </span>
              <span
                id={`${id}-${level}-hint`}
                className="block text-muted-foreground text-xs leading-snug"
              >
                {levelHint(level)}
              </span>
            </span>
          </Label>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

/** The Ministry's active Roles as toggle chips; the hint is the disabled add's reason. */
export function RoleChips({
  ministryId,
  value,
  onChange,
  optional,
  hintId,
}: RoleChipsProps) {
  const rolesQuery = useMinistryRoles({ ministryId });
  const roles = rolesQuery.data?.roles ?? [];
  const toggle = (roleId: string) =>
    onChange(
      value.includes(roleId)
        ? value.filter((held) => held !== roleId)
        : [...value, roleId],
    );
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 font-medium text-sm">
        {m.ministry_add_member_roles_legend()}
        {optional ? (
          <span className="font-normal text-muted-foreground">
            {' '}
            {m.ministry_add_member_roles_optional()}
          </span>
        ) : null}
      </legend>
      {rolesQuery.isPending ? (
        // Chip-high, so the chips land without a jump and "no Roles" never flashes.
        <Pending
          label={m.invitations_invite_roles_loading()}
          className="flex gap-2"
        >
          <Skeleton className="h-11 w-20 rounded-full md:h-9" />
          <Skeleton className="h-11 w-20 rounded-full md:h-9" />
        </Pending>
      ) : roles.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {m.ministry_add_member_no_roles()}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {roles.map((role) => {
            const on = value.includes(role.id);
            return (
              <Button
                key={role.id}
                type="button"
                variant={on ? 'default' : 'outline'}
                aria-pressed={on}
                onClick={() => toggle(role.id)}
                className="min-h-11 rounded-full px-4 md:min-h-9"
              >
                {on ? <Check aria-hidden="true" /> : null}
                {role.name}
              </Button>
            );
          })}
        </div>
      )}
      <p id={hintId} className="text-muted-foreground text-xs">
        {optional
          ? m.ministry_add_member_leader_roles_optional()
          : m.ministry_add_member_role_required()}
      </p>
    </fieldset>
  );
}

function CandidateRow({ candidate, picked }: CandidateRowProps) {
  const id = useId();
  const blocked = candidate.volunteersInAnotherChurch;
  return (
    <Label
      className={`add-member-candidate flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 font-normal ${blocked ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-muted/60 has-data-checked:bg-primary/8'}`}
    >
      <RadioGroupItem
        value={candidate.id}
        disabled={blocked}
        className="sr-only"
        aria-labelledby={`${id}-name ${id}-email${blocked ? ` ${id}-blocked` : ''}`}
      />
      <Initials name={candidate.name} />
      <span className="min-w-0 flex-1">
        <span id={`${id}-name`} className="flex items-center gap-2">
          <span
            className={`truncate font-medium ${blocked ? 'text-muted-foreground' : ''}`}
          >
            {candidate.name}
          </span>
          {candidate.isSelf ? (
            <Badge variant="secondary">{m.ministry_members_you()}</Badge>
          ) : null}
        </span>
        <span
          id={`${id}-email`}
          className="block truncate text-muted-foreground text-xs"
        >
          {candidate.email}
        </span>
        {blocked ? (
          <span
            id={`${id}-blocked`}
            className="mt-0.5 flex items-center gap-1 text-muted-foreground text-xs"
          >
            <Ban aria-hidden="true" className="size-3.5 shrink-0" />
            {m.ministry_add_member_volunteers_elsewhere()}
          </span>
        ) : null}
      </span>
      {picked ? (
        <Check aria-hidden="true" className="size-4 shrink-0 text-primary" />
      ) : null}
    </Label>
  );
}

/** "Quem entra": the server-searched radio list of Church Members not in the Ministry. */
function CandidateList({
  ministryId,
  ministryName,
  search,
  onSearch,
  picked,
  onPick,
}: CandidateListProps) {
  const id = useId();
  const [typed, setTyped] = useState(search);
  const trimmed = typed.trim();
  useEffect(() => {
    if (trimmed === search) return;
    const timer = setTimeout(() => onSearch(trimmed), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [trimmed, search, onSearch]);
  const query = useMinistryCandidates({ ministryId, search, enabled: true });
  const found = query.data?.pages.flatMap((page) => page.items) ?? [];
  // A search that leaves out the picked person keeps them on top, still picked.
  const candidates =
    picked && !found.some(({ id }) => id === picked.id)
      ? [picked, ...found]
      : found;
  const hasCandidates = query.data?.pages[0]?.hasCandidates ?? true;
  const loading = query.isLoading || query.isPlaceholderData;

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <Label htmlFor={`${id}-search`} className="font-medium text-sm">
        {m.ministry_add_member_who()}
      </Label>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id={`${id}-search`}
          type="search"
          placeholder={m.ministry_members_search_placeholder()}
          value={typed}
          maxLength={MINISTRY_MEMBERS_SEARCH_MAX_LENGTH}
          onChange={(event) => setTyped(event.target.value)}
          className="add-member-search min-h-11 md:min-h-9"
        />
      </div>
      {query.isError && candidates.length === 0 ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center gap-3">
            <span>{m.ministry_add_member_load_failed()}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => query.refetch()}
            >
              {m.common_retry()}
            </Button>
          </AlertDescription>
        </Alert>
      ) : loading ? (
        <Pending
          label={m.ministry_add_member_searching()}
          className="add-member-list space-y-2"
        >
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </Pending>
      ) : candidates.length === 0 ? (
        <div
          className="add-member-list space-y-2 py-6 text-center text-sm"
          role="status"
        >
          <p>
            {search && hasCandidates
              ? m.ministry_add_member_no_match({
                  search,
                  ministry: ministryName,
                })
              : m.ministry_add_member_everyone_here({ ministry: ministryName })}
          </p>
          <p className="text-muted-foreground">
            {m.ministry_add_member_invite_hint()}{' '}
            <Link
              to="/app/people"
              className="text-foreground underline underline-offset-2"
            >
              {m.ministry_add_member_invite_link()}
            </Link>
          </p>
        </div>
      ) : (
        <div className="add-member-list -mx-2 flex min-h-0 flex-col gap-2 overflow-y-auto">
          <RadioGroup
            aria-label={m.ministry_add_member_candidates_label({
              ministry: ministryName,
            })}
            value={picked?.id ?? ''}
            onValueChange={(value) => {
              const next = candidates.find((row) => row.id === value);
              if (next) onPick(next);
            }}
            className="content-start gap-0.5"
          >
            {candidates.map((candidate) => (
              <CandidateRow
                key={candidate.id}
                candidate={candidate}
                picked={picked?.id === candidate.id}
              />
            ))}
          </RadioGroup>
          {query.hasNextPage ? (
            <Button
              type="button"
              variant="outline"
              className="add-member-more"
              disabled={query.isFetchingNextPage}
              onClick={() => query.fetchNextPage()}
            >
              {query.isFetchingNextPage ? <Spinner /> : null}
              {query.isFetchingNextPage
                ? m.invitations_loading_more()
                : m.invitations_load_more()}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** On a phone, the picked person collapses to this card so the level and Roles fit. */
function PickedCard({ candidate, onChange }: PickedCardProps) {
  return (
    <div className="flex items-center gap-3 rounded-lg border p-3">
      <Initials name={candidate.name} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{candidate.name}</span>
        <span className="block truncate text-muted-foreground text-xs">
          {candidate.email}
        </span>
      </span>
      <Button
        type="button"
        variant="ghost"
        className="min-h-11"
        onClick={onChange}
      >
        {m.ministry_add_member_change()}
      </Button>
    </div>
  );
}

/**
 * "Adicionar pessoa" (ADR-0019): a Church Member joins the Ministry at once.
 * Who on the left, how they come in on the right; nothing moves on a pick.
 */
export function AddMinistryMemberDialog({
  ministryId,
  ministryName,
}: AddMinistryMemberDialogProps) {
  const hintId = useId();
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const { isChurchAdmin } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId;
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<MinistryCandidate>();
  const [level, setLevel] = useState<AddMemberLevel>('volunteer');
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [failure, setFailure] = useState<string>();
  const { refresh } = useMembershipChange({ memberId: picked?.id ?? '' });
  const effectiveLevel = isChurchAdmin ? level : 'volunteer';

  const reset = () => {
    setPicked(undefined);
    setSearch('');
    setLevel('volunteer');
    setRoleIds([]);
    setFailure(undefined);
  };
  const close = () => {
    setOpen(false);
    reset();
  };
  const pick = (candidate: MinistryCandidate) => {
    setPicked(candidate);
    setLevel('volunteer');
    setRoleIds([]);
    setFailure(undefined);
  };

  const refreshAfterAdd = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: ministryMembersQueryKey({ churchId, ministryId }),
      }),
      refresh(),
    ]);

  const add = useMutation({
    mutationFn: (candidate: MinistryCandidate) =>
      adminApi.addMinistryMember(ministryId, {
        memberId: candidate.id,
        ministryAccessLevel: effectiveLevel,
        roleIds,
      }),
    onSuccess: async (added, candidate) => {
      const ministry = added.ministry.name;
      // The server says whether anyone is told: only a self-add tells no one.
      if (added.notificationPending) {
        showAddedToast({
          added,
          name: candidate.name,
          refresh: refreshAfterAdd,
        });
      } else {
        toast.success(m.ministry_add_member_added_self({ ministry }), {
          description: m.ministry_add_member_no_notice(),
        });
      }
      close();
      await refreshAfterAdd();
    },
    onError: async (error) => {
      setFailure(refusalMessage(error));
      // Someone else may have added them meanwhile: the list shows what is true now.
      await refreshAfterAdd();
    },
  });

  const ready =
    Boolean(picked) && (effectiveLevel === 'leader' || roleIds.length > 0);
  const howPanel = picked ? (
    <div className="space-y-5">
      <LevelOptions
        value={level}
        onChange={(next) => {
          setLevel(next);
          setFailure(undefined);
        }}
        isChurchAdmin={isChurchAdmin}
      />
      <RoleChips
        ministryId={ministryId}
        value={roleIds}
        onChange={(next) => {
          setRoleIds(next);
          setFailure(undefined);
        }}
        optional={effectiveLevel === 'leader'}
        hintId={hintId}
      />
      {failure ? (
        <Alert variant="destructive">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  ) : (
    <div className="add-member-waiting flex h-full items-center justify-center rounded-lg border border-dashed p-6 text-center text-muted-foreground text-sm">
      {m.ministry_add_member_pick_first()}
    </div>
  );
  const list = (
    <CandidateList
      ministryId={ministryId}
      ministryName={ministryName}
      search={search}
      onSearch={setSearch}
      picked={picked}
      onPick={pick}
    />
  );

  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 md:min-h-0"
      >
        <UserPlus aria-hidden="true" />
        {m.ministry_add_member_open()}
      </Button>
      <ResponsiveFormSurface
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : close())}
        title={m.ministry_add_member_title({ ministry: ministryName })}
        description={m.ministry_add_member_description()}
        wide
        closeDisabled={add.isPending}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={close}
              disabled={add.isPending}
            >
              {m.ministries_cancel()}
            </Button>
            <Button
              type="button"
              disabled={!ready || add.isPending}
              aria-describedby={picked && !ready ? hintId : undefined}
              onClick={() => {
                if (picked) add.mutate(picked);
              }}
            >
              {add.isPending ? <Spinner /> : null}
              {picked
                ? m.ministry_add_member_submit_named({
                    name: firstName(picked.name),
                  })
                : m.ministry_add_member_submit()}
            </Button>
          </>
        }
      >
        {isDesktop ? (
          <div className="add-member-columns">
            {list}
            <div className="add-member-how">{howPanel}</div>
          </div>
        ) : picked ? (
          <div className="add-member-phone space-y-5">
            <PickedCard
              candidate={picked}
              onChange={() => setPicked(undefined)}
            />
            {howPanel}
          </div>
        ) : (
          <div className="add-member-phone">{list}</div>
        )}
      </ResponsiveFormSurface>
    </>
  );
}
