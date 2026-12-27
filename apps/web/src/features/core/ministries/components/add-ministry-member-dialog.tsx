import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Ban, Check, Search, UserPlus } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import './add-ministry-member-dialog.css';
import type {
  AddMinistryMemberDialogProps,
  CandidateListProps,
  CandidateRowProps,
  InitialsProps,
  MinistryCandidate,
  PickedCardProps,
} from './add-ministry-member-dialog.types';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Pending } from '@/components/ui/pending';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { refusalMessage } from '@/shared/ministry-membership/add-member-refusal';
import { MinistryPlaceFields } from '@/shared/ministry-membership/ministry-place-fields';
import type { MinistryPlaceLevel } from '@/shared/ministry-membership/ministry-place-fields.types';
import { showAddedToast } from '@/shared/ministry-membership/show-added-toast';
import { useMembershipChange } from '@/shared/ministry-membership/use-membership-change';
import {
  MINISTRY_MEMBERS_SEARCH_MAX_LENGTH,
  ministryMembersQueryKey,
  useMinistryCandidates,
} from '@/shared/queries/ministry-members-queries';
import { adminApi } from '@/utils/api-instances';
import { formatVolunteerInitials } from '@/utils/format-volunteer-initials';

const SEARCH_DEBOUNCE_MS = 300;

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

function Initials({ name, photoUrl }: InitialsProps) {
  return (
    <Avatar aria-hidden="true" className="size-9">
      {/* Always mounted, so a photo that goes brings the initials back. */}
      <AvatarImage src={photoUrl ?? undefined} alt="" />
      <AvatarFallback className="font-medium text-xs">
        {formatVolunteerInitials({ volunteerName: name })}
      </AvatarFallback>
    </Avatar>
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
      <Initials name={candidate.name} photoUrl={candidate.photoUrl} />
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
      <Initials name={candidate.name} photoUrl={candidate.photoUrl} />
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
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId;
  // The browser has no user id for the person: a condition naming them answers no.
  const addsLeaders = access.can({
    permission: 'core:ministry-members.change',
    record: {
      churchId: churchId ?? '',
      ministryId,
      ministryAccessLevel: 'leader',
      operation: 'add',
    },
  });
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<MinistryCandidate>();
  const [level, setLevel] = useState<MinistryPlaceLevel>('volunteer');
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [failure, setFailure] = useState<string>();
  const { refresh } = useMembershipChange({ memberId: picked?.id ?? '' });
  const effectiveLevel = addsLeaders ? level : 'volunteer';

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
      showAddedToast({
        added,
        name: candidate.name,
        refresh: refreshAfterAdd,
      });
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
    <MinistryPlaceFields
      ministryId={ministryId}
      level={
        addsLeaders
          ? {
              mode: 'choose',
              value: level,
              onChange: (next) => {
                setLevel(next);
                setFailure(undefined);
              },
            }
          : { mode: 'announce', value: 'volunteer' }
      }
      roles={{
        value: roleIds,
        onChange: (next) => {
          setRoleIds(next);
          setFailure(undefined);
        },
        hintId,
      }}
    >
      {failure ? (
        <Alert variant="destructive">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      ) : null}
    </MinistryPlaceFields>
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
        className="min-h-11 max-md:text-sm md:min-h-0"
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
