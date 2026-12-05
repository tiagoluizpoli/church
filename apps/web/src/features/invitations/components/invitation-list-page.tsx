import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import type {
  FilterBarProps,
  InvitationLinkProps,
  InvitationListPageProps,
  InvitationRowProps,
  RowActionProps,
  StatusFilter,
} from './invitation-list-page.types';
import {
  Grants,
  isAddressable,
  RevokeDialog,
  useResend,
} from './invitation-parts';
import { HeaderStatChip } from '@/components/header-stat-chip';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import { InviteDialog } from '@/features/invitations/components/invite-dialog';
import {
  type InvitationFilters,
  useInvitationList,
} from '@/features/invitations/invitation-queries';
import { PeopleTabs } from '@/features/people/components/people-tabs';
import type { ListInvitations200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';
import { cn } from '@/lib/utils';
import { useDebouncedSearch } from '@/shared/hooks/use-debounced-search';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatInstantOf } from '@/shared/utils/church-time';

const STATUSES: StatusFilter[] = [
  'pending',
  'expired',
  'accepted',
  'declined',
  'revoked',
];

function statusLabel(status: StatusFilter): string {
  return {
    pending: m.invitations_status_pending(),
    expired: m.invitations_status_expired(),
    accepted: m.invitations_status_accepted(),
    declined: m.invitations_status_declined(),
    revoked: m.invitations_status_revoked(),
  }[status];
}

function invitedAsLabel(value: string): string {
  if (value === 'admin') return m.join_church_access_admin();
  return value === 'leader'
    ? m.ministry_invitation_access_leader()
    : m.ministry_invitation_access_volunteer();
}

function endDate({ item }: RowActionProps): string | null | undefined {
  return item.displayStatus === 'pending' ? item.expiresAt : item.closure?.at;
}

function invitationRowId(item: ListInvitations200ItemsItem): string {
  return `${item.kind}:${item.id}`;
}

/** The ⋯ menu with the actions the server allows; nothing when none. */
function RowActions({ item }: RowActionProps) {
  const { pending, resend } = useResend(item);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const addressable = isAddressable(item);
  const canResend = item.canResend && addressable;
  const canRevoke = item.canRevoke && addressable;
  if (!canResend && !canRevoke) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="max-md:size-11"
              aria-label={m.invitations_actions_label({ email: item.email })}
            />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          {canResend ? (
            <DropdownMenuItem
              className="min-h-11 md:min-h-0"
              disabled={pending}
              onClick={resend}
            >
              {pending ? <Spinner /> : null}
              {pending ? m.invitations_resending() : m.invitations_resend()}
            </DropdownMenuItem>
          ) : null}
          {canRevoke ? (
            <DropdownMenuItem
              className="min-h-11 md:min-h-0"
              variant="destructive"
              onClick={() => setRevokeOpen(true)}
            >
              {m.invitations_revoke()}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {canRevoke ? (
        <RevokeDialog
          item={item}
          open={revokeOpen}
          onOpenChange={setRevokeOpen}
        />
      ) : null}
    </>
  );
}

/** The email as a link to the invitation's page; `stretched` makes its whole card the target. */
function InvitationLink({ item, stretched }: InvitationLinkProps) {
  return (
    <Link
      to="/app/people/invitations/$invitationKind/$invitationId"
      params={{ invitationKind: item.kind, invitationId: item.id }}
      aria-label={m.invitations_open_label({ email: item.email })}
      className={cn(
        'min-w-0 font-medium underline-offset-2 [overflow-wrap:anywhere] hover:underline',
        stretched && 'after:absolute after:inset-0 after:rounded-[inherit]',
      )}
    >
      {item.email}
    </Link>
  );
}

function InvitationCard({ item, timeZone }: InvitationRowProps) {
  const date = endDate({ item });
  return (
    <div className="surface-subtle workspace-panel relative space-y-1">
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <InvitationLink item={item} stretched />
          <Badge variant="outline">{statusLabel(item.displayStatus)}</Badge>
        </div>
        <div className="relative z-10 -my-2 -mr-2">
          <RowActions item={item} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Grants item={item} />
        {date ? (
          <span className="text-muted-foreground text-sm">
            {formatInstantOf({ value: date, timeZone })}
          </span>
        ) : null}
      </div>
    </div>
  );
}

const ANY = 'any';

function FilterBar({ filters, options, onChange }: FilterBarProps) {
  const committed = filters.email ?? '';
  const {
    search: email,
    setSearch: setEmail,
    commitNow,
  } = useDebouncedSearch({
    committed,
    onCommit: ({ search }) => onChange({ ...filters, email: search }),
  });
  const isAdmin = options?.invitedAs.includes('admin') ?? false;
  const showMinistry = isAdmin || (options?.ministries.length ?? 0) >= 2;
  const status = filters.status ?? 'pending';
  return (
    <form
      aria-label={m.invitations_filters_label()}
      className="flex flex-col gap-3 md:flex-row md:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        commitNow();
      }}
    >
      <div className="flex min-w-48 flex-1 flex-col gap-1">
        <Label htmlFor="invitations-filter-email">
          {m.invitations_filter_email()}
        </Label>
        <Input
          id="invitations-filter-email"
          type="search"
          value={email}
          className="min-h-11 md:min-h-0"
          maxLength={254}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="invitations-filter-status">
          {m.invitations_filter_status()}
        </Label>
        <Select
          value={status}
          onValueChange={(value) =>
            onChange({
              ...filters,
              status: value as InvitationFilters['status'],
            })
          }
        >
          <SelectTrigger
            id="invitations-filter-status"
            className="min-h-11 w-full md:min-h-0 md:w-48"
          >
            <SelectValue>
              {status === ANY
                ? m.invitations_filter_all()
                : statusLabel(status as StatusFilter)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>{m.invitations_filter_all()}</SelectItem>
            {STATUSES.map((value) => (
              <SelectItem key={value} value={value}>
                {statusLabel(value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {showMinistry ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor="invitations-filter-ministry">
            {m.invitations_filter_ministry()}
          </Label>
          <Select
            value={filters.ministryId ?? ANY}
            onValueChange={(value) =>
              onChange({
                ...filters,
                ministryId: value === ANY ? undefined : (value ?? undefined),
              })
            }
          >
            <SelectTrigger
              id="invitations-filter-ministry"
              className="min-h-11 w-full md:min-h-0 md:w-48"
            >
              <SelectValue>
                {options?.ministries.find((x) => x.id === filters.ministryId)
                  ?.name ?? m.invitations_filter_any()}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>{m.invitations_filter_any()}</SelectItem>
              {options?.ministries.map((ministry) => (
                <SelectItem key={ministry.id} value={ministry.id}>
                  {ministry.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <Label htmlFor="invitations-filter-invited-as">
          {m.invitations_filter_invited_as()}
        </Label>
        <Select
          value={filters.invitedAs ?? ANY}
          onValueChange={(value) =>
            onChange({
              ...filters,
              invitedAs:
                value === ANY
                  ? undefined
                  : (value as InvitationFilters['invitedAs']),
            })
          }
        >
          <SelectTrigger
            id="invitations-filter-invited-as"
            className="min-h-11 w-full md:min-h-0 md:w-48"
          >
            <SelectValue>
              {filters.invitedAs
                ? invitedAsLabel(filters.invitedAs)
                : m.invitations_filter_any()}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>{m.invitations_filter_any()}</SelectItem>
            {options?.invitedAs.map((value) => (
              <SelectItem key={value} value={value}>
                {invitedAsLabel(value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </form>
  );
}

/** The Active Church's invitations and their history within the caller's authority, with Resend and Revoke where allowed. */
export function InvitationListPage({
  filters,
  onFiltersChange,
}: InvitationListPageProps) {
  const { churchTimezone } = useTimezone();
  const query = useInvitationList({ filters });
  const data =
    query.isError && !query.isFetchNextPageError ? undefined : query.data;
  const items = data?.pages.flatMap((page) => page.items) ?? [];
  const options = data?.pages[0]?.options;
  const counts = data?.pages[0]?.counts;
  const status = filters.status ?? 'pending';
  const isFiltered = Boolean(
    filters.ministryId || filters.invitedAs || filters.email,
  );
  // A new filter set shows the previous rows only as placeholder data.
  const loading = query.isLoading || query.isPlaceholderData;
  // The server defaults to Pending, so the default status stays off the request.
  const change = (next: InvitationFilters) =>
    onFiltersChange({
      ...next,
      status: next.status === 'pending' ? undefined : next.status,
    });

  return (
    <WorkspacePage>
      <WorkspaceIntroPanel
        title={m.nav_people()}
        description={m.people_description()}
        autoFocusTitle
        aside={
          counts ? (
            <div className="flex w-full flex-wrap items-center gap-2 xl:w-auto xl:justify-end">
              <HeaderStatChip
                testId="invitations-pending-chip"
                label={m.invitations_stat_pending()}
                value={counts.pending}
              />
              <HeaderStatChip
                testId="invitations-expired-chip"
                label={m.invitations_stat_expired()}
                value={counts.expired}
              />
            </div>
          ) : undefined
        }
      />
      <PeopleTabs pendingInvitations={counts?.pending} />
      <FilterBar filters={filters} options={options} onChange={change} />
      <div
        className={
          query.isSuccess &&
          !loading &&
          !isFiltered &&
          status === 'pending' &&
          items.length === 0
            ? 'space-y-2'
            : 'flex justify-end'
        }
      >
        {query.isSuccess &&
        !loading &&
        !isFiltered &&
        status === 'pending' &&
        items.length === 0 ? (
          <p role="status" className="text-muted-foreground">
            {m.invitations_empty()}
          </p>
        ) : null}
        <InviteDialog />
      </div>
      {query.isError && items.length === 0 ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center gap-3">
            <span>{m.invitations_load_failed()}</span>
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
      ) : loading ? (
        <Card className="surface-panel">
          <CardContent>
            <Pending
              className="grid gap-3 md:gap-0"
              label={m.invitations_loading()}
            >
              <Skeleton className="hidden h-[41px] w-full md:block" />
              {[0, 1, 2].map((row) => (
                <Skeleton
                  key={row}
                  className="h-27 w-full md:mt-px md:h-[40px]"
                />
              ))}
            </Pending>
          </CardContent>
        </Card>
      ) : items.length === 0 &&
        !isFiltered &&
        status === 'pending' ? null : items.length === 0 ? (
        <div className="space-y-2" role="status">
          <p className="text-muted-foreground">
            {isFiltered
              ? m.invitations_empty_filtered()
              : status === 'pending'
                ? m.invitations_empty()
                : status === 'any'
                  ? m.invitations_empty_history()
                  : status === 'expired'
                    ? m.invitations_empty_expired()
                    : status === 'accepted'
                      ? m.invitations_empty_accepted()
                      : status === 'declined'
                        ? m.invitations_empty_declined()
                        : m.invitations_empty_revoked()}
          </p>
          {isFiltered ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 md:min-h-0"
              onClick={() => change({ status: filters.status })}
            >
              {m.invitations_clear_filters()}
            </Button>
          ) : null}
        </div>
      ) : (
        <Card className="surface-panel">
          <CardContent className="space-y-3">
            <DataTable<ListInvitations200ItemsItem>
              aria-label={m.invitations_list_label()}
              columns={[
                {
                  id: 'invitation',
                  name: m.invitations_column_invitation(),
                  isRowHeader: true,
                },
                { id: 'status', name: m.invitations_column_status() },
                { id: 'grants', name: m.invitations_column_grants() },
                { id: 'end', name: m.invitations_column_end() },
                { id: 'actions', name: m.invitations_column_actions() },
              ]}
              items={items}
              rowId={({ item }) => invitationRowId(item)}
              renderCell={({ item, column }) => {
                if (column.id === 'status')
                  return (
                    <Badge variant="outline">
                      {statusLabel(item.displayStatus)}
                    </Badge>
                  );
                if (column.id === 'grants') return <Grants item={item} />;
                if (column.id === 'actions') return <RowActions item={item} />;
                if (column.id === 'end') {
                  const date = endDate({ item });
                  return date
                    ? formatInstantOf({ value: date, timeZone: churchTimezone })
                    : null;
                }
                return <InvitationLink item={item} />;
              }}
              renderMobileCard={({ item }) => (
                <InvitationCard item={item} timeZone={churchTimezone} />
              )}
            />
            {query.isFetchNextPageError ? (
              <Alert variant="destructive">
                <AlertDescription className="flex items-center gap-3">
                  <span>{m.invitations_load_failed()}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11 md:min-h-0"
                    onClick={() => query.fetchNextPage()}
                  >
                    {m.invitations_retry()}
                  </Button>
                </AlertDescription>
              </Alert>
            ) : null}
            {query.hasNextPage && !query.isFetchNextPageError ? (
              <Button
                type="button"
                variant="outline"
                disabled={query.isFetchingNextPage}
                className="min-h-11 w-full md:min-h-0 md:w-auto"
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
    </WorkspacePage>
  );
}
