import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AddMinistryMemberDialog } from './add-ministry-member-dialog';
import type {
  MinistryMemberProps,
  MinistryMemberRolesProps,
  MinistryMembersFilterBarProps,
  MinistryMembersTabProps,
} from './ministry-members-tab.types';
import { HeaderStatChip } from '@/components/header-stat-chip';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Pending } from '@/components/ui/pending';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { MinistryMembersInvite } from '@/features/ministries/components/ministry-members-invite';
import {
  MINISTRY_MEMBERS_SEARCH_MAX_LENGTH,
  useMinistryMembers,
} from '@/features/ministries/ministry-members-queries';
import { useMinistry } from '@/features/ministries/ministry-queries';
import { useMinistryRoles } from '@/features/ministries/role-queries';
import { cn } from '@/lib/utils';

const ANY = 'any';
const SEARCH_DEBOUNCE_MS = 300;
const SKELETON_ROWS = [0, 1, 2];
const FIELD = 'flex flex-col gap-1';
const TRIGGER = 'min-h-11 w-full md:min-h-0 md:w-48';
const LEVELS = ['volunteer', 'leader'] as const;
const ONE_LINE_ROLES = 2;

function levelLabel(level: string): string {
  return level === 'leader'
    ? m.ministry_access_level_leader()
    : m.ministry_access_level_volunteer();
}

function memberColumns(): DataTableColumn[] {
  return [
    { id: 'name', name: m.people_column_name(), isRowHeader: true },
    { id: 'roles', name: m.ministry_members_column_roles() },
    { id: 'level', name: m.ministry_members_column_level() },
    { id: 'actions', name: m.people_column_actions() },
  ];
}

function MemberName({ member }: MinistryMemberProps) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="truncate font-medium">{member.name}</span>
      {member.isSelf ? (
        <Badge variant="secondary">{m.ministry_members_you()}</Badge>
      ) : null}
    </span>
  );
}

function roleLabel(role: MinistryMemberProps['member']['roles'][number]) {
  return role.archived
    ? `${role.name} · ${m.people_role_archived()}`
    : role.name;
}

function MemberRoles({ member, oneLine = false }: MinistryMemberRolesProps) {
  if (member.roles.length === 0) {
    return (
      <span className="text-muted-foreground text-sm">
        {m.ministry_members_no_roles()}
      </span>
    );
  }
  const shown = oneLine ? member.roles.slice(0, ONE_LINE_ROLES) : member.roles;
  const rest = member.roles.slice(shown.length);
  return (
    <span
      className={
        oneLine ? 'flex min-w-0 items-center gap-1.5' : 'flex flex-wrap gap-1.5'
      }
    >
      {shown.map((role) => (
        <Badge
          key={role.id}
          variant="outline"
          className={cn(
            oneLine && 'min-w-0 truncate',
            role.archived && 'text-muted-foreground',
          )}
        >
          {roleLabel(role)}
        </Badge>
      ))}
      {rest.length > 0 ? (
        <Badge variant="secondary" className="shrink-0">
          <span aria-hidden="true">
            {m.ministry_members_more_roles({ count: rest.length })}
          </span>
          <span className="sr-only">{rest.map(roleLabel).join(', ')}</span>
        </Badge>
      ) : null}
    </span>
  );
}

function MemberAction({ member }: MinistryMemberProps) {
  return (
    <Link
      to="/app/people/$memberId"
      params={{ memberId: member.id }}
      aria-label={m.people_view_label({ name: member.name })}
      className={buttonVariants({ variant: 'outline', size: 'xs' })}
    >
      {m.people_view()}
    </Link>
  );
}

function MemberCard({ member }: MinistryMemberProps) {
  return (
    <Link
      to="/app/people/$memberId"
      params={{ memberId: member.id }}
      className="surface-subtle workspace-panel flex min-h-11 items-center gap-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="min-w-0 flex-1 space-y-2">
        <MemberName member={member} />
        <p className="break-all text-muted-foreground text-sm">
          {member.email}
        </p>
        <p className="text-sm">{levelLabel(member.ministryAccessLevel)}</p>
        <MemberRoles member={member} />
      </div>
      {/* The whole card opens the person; the chevron says so. */}
      <ChevronRight
        aria-hidden="true"
        className="size-5 shrink-0 text-muted-foreground"
      />
    </Link>
  );
}

function FilterBar({
  filters,
  roles,
  onChange,
}: MinistryMembersFilterBarProps) {
  const committed = filters.search ?? '';
  const [search, setSearch] = useState(committed);
  const [syncedSearch, setSyncedSearch] = useState(committed);
  // A URL change from outside (clear filters, back/forward) replaces the typed text; our own commit keeps it as typed.
  if (committed !== syncedSearch) {
    setSyncedSearch(committed);
    if (committed !== search.trim()) setSearch(committed);
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The latest filters and handler, so a pending debounce never applies stale ones.
  const latest = useRef({ filters, onChange });
  latest.current = { filters, onChange };
  const trimmed = search.trim();
  const commitSearch = () => {
    clearTimeout(timer.current);
    latest.current.onChange({
      ...latest.current.filters,
      search: trimmed || undefined,
    });
  };
  useEffect(() => {
    if (trimmed === committed) return;
    timer.current = setTimeout(
      () =>
        latest.current.onChange({
          ...latest.current.filters,
          search: trimmed || undefined,
        }),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer.current);
  }, [trimmed, committed]);
  return (
    <form
      aria-label={m.ministry_members_filters_label()}
      className="flex flex-col gap-3 md:flex-row md:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        commitSearch();
      }}
    >
      <div className={`${FIELD} min-w-48 flex-1`}>
        <Label htmlFor="ministry-members-search">
          {m.ministry_members_filter_search()}
        </Label>
        <Input
          id="ministry-members-search"
          type="search"
          placeholder={m.ministry_members_search_placeholder()}
          value={search}
          maxLength={MINISTRY_MEMBERS_SEARCH_MAX_LENGTH}
          onChange={(event) => setSearch(event.target.value)}
          className="min-h-11 md:min-h-0"
        />
      </div>
      <div className={FIELD}>
        <Label htmlFor="ministry-members-level">
          {m.ministry_members_filter_level()}
        </Label>
        <Select
          value={filters.level ?? ANY}
          onValueChange={(value) =>
            onChange({
              ...filters,
              level: LEVELS.find((level) => level === value),
            })
          }
        >
          <SelectTrigger id="ministry-members-level" className={TRIGGER}>
            <SelectValue>
              {filters.level
                ? levelLabel(filters.level)
                : m.ministry_members_filter_all_levels()}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>
              {m.ministry_members_filter_all_levels()}
            </SelectItem>
            {LEVELS.map((level) => (
              <SelectItem key={level} value={level}>
                {levelLabel(level)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className={FIELD}>
        <Label htmlFor="ministry-members-role">
          {m.ministry_members_filter_role()}
        </Label>
        <Select
          value={filters.roleId ?? ANY}
          onValueChange={(value) =>
            onChange({
              ...filters,
              roleId: value && value !== ANY ? value : undefined,
            })
          }
        >
          <SelectTrigger id="ministry-members-role" className={TRIGGER}>
            <SelectValue>
              {roles.find((role) => role.id === filters.roleId)?.name ??
                m.ministry_members_filter_all_roles()}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>
              {m.ministry_members_filter_all_roles()}
            </SelectItem>
            {roles.map((role) => (
              <SelectItem key={role.id} value={role.id}>
                {role.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </form>
  );
}

/** The Ministry's Membros tab: counts, server-run filters and who serves there. */
export function MinistryMembersTab({
  ministryId,
  filters,
  onFiltersChange,
}: MinistryMembersTabProps) {
  const ministryName = useMinistry({ ministryId }).data?.name ?? '';
  const rolesQuery = useMinistryRoles({ ministryId });
  const roles = rolesQuery.data?.roles ?? [];
  const query = useMinistryMembers({ ministryId, filters });
  // The Role filter offers only the active Roles; a stale or foreign one (an old link) is dropped, never shown as "Todas".
  const staleRoleId =
    rolesQuery.isSuccess &&
    filters.roleId !== undefined &&
    !roles.some((role) => role.id === filters.roleId);
  useEffect(() => {
    if (staleRoleId) onFiltersChange({ ...filters, roleId: undefined });
  }, [staleRoleId, filters, onFiltersChange]);
  // A refused refetch keeps React Query's previous pages; drop them so refused rows are not shown.
  const data =
    query.isError && !query.isFetchNextPageError ? undefined : query.data;
  const items = data?.pages.flatMap((page) => page.items) ?? [];
  const counts = data?.pages[0]?.counts;
  const isFiltered = Boolean(filters.search || filters.level || filters.roleId);
  // A new filter set shows the previous rows only as placeholder data.
  const loading = query.isLoading || query.isPlaceholderData;

  return (
    <div className="space-y-4">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
        {counts ? (
          <ul
            aria-label={m.ministry_members_counts_label()}
            className="flex flex-wrap items-center gap-2"
          >
            <li>
              <HeaderStatChip
                testId="ministry-members-total-chip"
                label={m.people_stat_total()}
                value={counts.total}
              />
            </li>
            <li>
              <HeaderStatChip
                testId="ministry-members-leaders-chip"
                label={m.people_stat_leaders()}
                value={counts.leaders}
              />
            </li>
            <li>
              <HeaderStatChip
                testId="ministry-members-volunteers-chip"
                label={m.people_stat_volunteers()}
                value={counts.volunteers}
              />
            </li>
          </ul>
        ) : null}
        {/* In the body below the counts, never in the intro panel: invite someone new, or add a Church Member. */}
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <MinistryMembersInvite ministryId={ministryId} />
          <AddMinistryMemberDialog
            ministryId={ministryId}
            ministryName={ministryName}
          />
        </div>
      </div>
      <FilterBar filters={filters} roles={roles} onChange={onFiltersChange} />
      {query.isError && items.length === 0 ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center gap-3">
            <span>{m.ministry_members_load_failed()}</span>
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
        <Card className="surface-panel">
          <CardContent>
            <Pending
              className="grid gap-3 md:gap-0"
              label={m.ministry_members_loading()}
            >
              <Skeleton className="hidden h-[41px] w-full md:block" />
              {SKELETON_ROWS.map((row) => (
                <Skeleton
                  key={row}
                  className="h-24 w-full md:mt-px md:h-[40px]"
                />
              ))}
            </Pending>
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <div className="space-y-2" role="status">
          <p className="text-muted-foreground">
            {isFiltered
              ? m.ministry_members_empty_filtered()
              : m.ministry_members_empty()}
          </p>
          {isFiltered ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 md:min-h-0"
              onClick={() => onFiltersChange({})}
            >
              {m.invitations_clear_filters()}
            </Button>
          ) : null}
        </div>
      ) : (
        <Card className="surface-panel">
          <CardContent className="space-y-3">
            <DataTable
              aria-label={m.ministry_members_list_label({
                ministry: ministryName,
              })}
              columns={memberColumns()}
              items={items}
              rowId={({ item }) => item.id}
              mobileListTestId="ministry-members-mobile-list"
              renderCell={({ item, column }) => {
                if (column.id === 'name') return <MemberName member={item} />;
                if (column.id === 'roles')
                  return <MemberRoles member={item} oneLine />;
                if (column.id === 'level')
                  return (
                    <span className="whitespace-nowrap text-sm">
                      {levelLabel(item.ministryAccessLevel)}
                    </span>
                  );
                if (column.id === 'actions')
                  return <MemberAction member={item} />;
                return null;
              }}
              renderMobileCard={({ item }) => <MemberCard member={item} />}
            />
            {query.isFetchNextPageError ? (
              <Alert variant="destructive">
                <AlertDescription className="flex items-center gap-3">
                  <span>{m.ministry_members_load_failed()}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={query.isFetchingNextPage}
                    onClick={() => query.fetchNextPage()}
                  >
                    {m.common_retry()}
                  </Button>
                </AlertDescription>
              </Alert>
            ) : null}
            {query.hasNextPage && !query.isFetchNextPageError ? (
              <Button
                type="button"
                variant="outline"
                disabled={query.isFetchingNextPage}
                onClick={() => query.fetchNextPage()}
              >
                {query.isFetchingNextPage ? <Spinner /> : null}
                {query.isFetchingNextPage
                  ? m.invitations_loading_more()
                  : m.invitations_load_more()}
              </Button>
            ) : null}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
