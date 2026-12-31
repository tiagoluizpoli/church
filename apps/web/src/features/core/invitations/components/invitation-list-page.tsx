import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import type {
  FilterBarProps,
  InvitationListPageProps,
  InvitationOutcome,
  InvitationRowProps,
  RowActionProps,
} from './invitation-list-page.types';
import {
  Addressee,
  addresseeOf,
  Grants,
  isAddressable,
  RevokeDialog,
  useResend,
} from './invitation-parts';
import {
  FILTER_TOOLBAR_FILTERS,
  FILTER_TOOLBAR_SEARCH,
  FilterToolbar,
} from '@/components/filter-toolbar';
import { HeaderStatChip } from '@/components/header-stat-chip';
import {
  RowActions,
  RowActionsMenu,
  RowViewAction,
} from '@/components/row-actions';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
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
import { CutTooltip } from '@/components/ui/tooltip';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import { InviteDialog } from '@/features/core/invitations/components/invite-dialog';
import {
  type InvitationFilters,
  useInvitationList,
} from '@/features/core/invitations/invitation-queries';
import {
  DEFAULT_INVITATION_STATUSES,
  INVITATION_STATUSES,
  invitationStatusParam,
  parseInvitationStatuses,
} from '@/features/core/invitations/invitation-status';
import type { InvitationStatus } from '@/features/core/invitations/invitation-status.types';
import { useMediaQuery, XL_MEDIA_QUERY } from '@/hooks/use-media-query';
import type { ListInvitations200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';
import { MinistrySelect } from '@/shared/components/ministry-select';
import { useDebouncedSearch } from '@/shared/hooks/use-debounced-search';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { PeopleTabs } from '@/shared/people/people-tabs';
import { useDropUnknownMinistry } from '@/shared/people/use-drop-unknown-ministry';
import { formatInstantOf } from '@/shared/utils/church-time';
import './invitation-list-page.css';

function statusLabel(status: InvitationStatus): string {
  return {
    pending: m.invitations_status_pending(),
    expired: m.invitations_status_expired(),
    closed: m.invitations_status_closed(),
  }[status];
}

function invitedAsLabel(value: string): string {
  if (value === 'admin') return m.join_church_access_admin();
  return value === 'leader'
    ? m.ministry_access_level_leader()
    : m.ministry_access_level_volunteer();
}

function endDate({ item }: RowActionProps): string | null | undefined {
  return item.displayStatus === 'closed' ? item.closure?.at : item.expiresAt;
}

/** How a closed offer ended; the filter keeps the one word for all of them. */
const OUTCOMES: Record<
  Exclude<ListInvitations200ItemsItem['status'], 'pending'>,
  InvitationOutcome
> = {
  accepted: {
    label: m.invitations_status_accepted,
    on: m.invitations_accepted_on,
  },
  rejected: {
    label: m.invitations_status_declined,
    on: m.invitations_declined_on,
  },
  canceled: {
    label: m.invitations_status_revoked,
    on: m.invitations_revoked_on,
  },
};

/** The row's own word: a closed one says how it ended. */
function rowStatusLabel({ item }: RowActionProps): string {
  return item.status === 'pending'
    ? statusLabel(item.displayStatus)
    : OUTCOMES[item.status].label();
}

/** The date with what it is: the same column holds the end of different states. */
function endLabel({ item, timeZone }: InvitationRowProps): string | null {
  const value = endDate({ item });
  if (!value) return null;
  const date = formatInstantOf({ value, timeZone });
  if (item.status !== 'pending') return OUTCOMES[item.status].on({ date });
  return item.displayStatus === 'expired'
    ? m.invitations_expired_on({ date })
    : m.invitations_expires({ date });
}

function invitationRowId(item: ListInvitations200ItemsItem): string {
  return `${item.kind}:${item.id}`;
}

/** The eye that opens the invitation, then the ⋯ menu with the actions the server allows (none, no menu). */
function InvitationActions({ item }: RowActionProps) {
  const { pending, resend } = useResend(item);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const addressable = isAddressable(item);
  const canResend = item.canResend && addressable;
  const canRevoke = item.canRevoke && addressable;
  return (
    <RowActions>
      <RowViewAction
        label={m.invitations_view_label({ email: addresseeOf(item) })}
        render={
          <Link
            to="/app/people/invitations/$invitationKind/$invitationId"
            params={{ invitationKind: item.kind, invitationId: item.id }}
          />
        }
      />
      {canResend || canRevoke ? (
        <RowActionsMenu
          label={m.invitations_actions_label({ email: addresseeOf(item) })}
        >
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
        </RowActionsMenu>
      ) : null}
      {canRevoke ? (
        <RevokeDialog
          item={item}
          open={revokeOpen}
          onOpenChange={setRevokeOpen}
        />
      ) : null}
    </RowActions>
  );
}

function InvitationCard({ item, timeZone }: InvitationRowProps) {
  const end = endLabel({ item, timeZone });
  return (
    <div className="surface-subtle workspace-panel space-y-1">
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 font-medium text-sm [overflow-wrap:anywhere]">
            <Addressee email={item.email} />
          </span>
          <Badge variant="outline">{rowStatusLabel({ item })}</Badge>
        </div>
        <div className="-my-2 -mr-2">
          <InvitationActions item={item} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Grants item={item} />
        {end ? (
          <span className="text-muted-foreground text-sm">{end}</span>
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
  const statuses =
    parseInvitationStatuses({ param: filters.status }) ??
    DEFAULT_INVITATION_STATUSES;
  return (
    <form
      aria-label={m.invitations_filters_label()}
      className={FILTER_TOOLBAR_FILTERS}
      onSubmit={(event) => {
        event.preventDefault();
        commitNow();
      }}
    >
      <div className={`flex flex-col gap-1 ${FILTER_TOOLBAR_SEARCH}`}>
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
          multiple
          value={statuses}
          onValueChange={(value) => {
            // The filter always keeps at least one status.
            if (value.length === 0) return;
            onChange({ ...filters, status: value.join(',') });
          }}
        >
          <SelectTrigger
            id="invitations-filter-status"
            className="min-h-11 w-full md:min-h-0 md:w-64"
          >
            <SelectValue>{statuses.map(statusLabel).join(', ')}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {INVITATION_STATUSES.map((value) => (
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
          <MinistrySelect
            id="invitations-filter-ministry"
            className="min-h-11 w-full md:min-h-0 md:w-48"
            ministries={options?.ministries ?? []}
            broadOptions={[
              { value: ANY, label: m.people_filter_all_ministries() },
            ]}
            value={filters.ministryId ?? ANY}
            onValueChange={(value) =>
              onChange({
                ...filters,
                ministryId: value === ANY ? undefined : value,
              })
            }
          />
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
  // Below 1280px the desktop table has no room for the date; the invitation's own page has it.
  const showDate = useMediaQuery(XL_MEDIA_QUERY);
  const query = useInvitationList({ filters });
  useDropUnknownMinistry({ error: query.error, filters, onFiltersChange });
  const data =
    query.isError && !query.isFetchNextPageError ? undefined : query.data;
  const items = data?.pages.flatMap((page) => page.items) ?? [];
  const options = data?.pages[0]?.options;
  const counts = data?.pages[0]?.counts;
  // The route keeps the default statuses off `filters`, so any status here is a filter.
  const isFiltered = Boolean(
    filters.status || filters.ministryId || filters.invitedAs || filters.email,
  );
  // A new filter set shows the previous rows only as placeholder data.
  const loading = query.isLoading || query.isPlaceholderData;
  // The server defaults to Pendente + Expirado, so the default stays off the request.
  const change = (next: InvitationFilters) =>
    onFiltersChange({
      ...next,
      status: invitationStatusParam({ param: next.status }),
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
              {[
                {
                  testId: 'invitations-pending-chip',
                  label: m.invitations_stat_pending(),
                  value: counts.pending,
                },
                {
                  testId: 'invitations-expired-chip',
                  label: m.invitations_stat_expired(),
                  value: counts.expired,
                },
              ]
                .filter((chip) => chip.value > 0)
                .map((chip) => (
                  <HeaderStatChip key={chip.testId} {...chip} />
                ))}
            </div>
          ) : undefined
        }
      />
      <PeopleTabs pendingInvitations={counts?.pending} />
      <FilterToolbar action={<InviteDialog />}>
        <FilterBar filters={filters} options={options} onChange={change} />
      </FilterToolbar>
      {query.isSuccess && !loading && !isFiltered && items.length === 0 ? (
        <p role="status" className="text-muted-foreground">
          {m.invitations_empty()}
        </p>
      ) : null}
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
      ) : items.length === 0 && !isFiltered ? null : items.length === 0 ? (
        <div className="space-y-2" role="status">
          <p className="text-muted-foreground">
            {m.invitations_empty_filtered()}
          </p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 md:min-h-0"
            onClick={() => change({})}
          >
            {m.invitations_clear_filters()}
          </Button>
        </div>
      ) : (
        <Card className="surface-panel">
          <CardContent className="space-y-3">
            <DataTable<ListInvitations200ItemsItem>
              aria-label={m.invitations_list_label()}
              className="invitations-table"
              columns={[
                {
                  id: 'invitation',
                  name: m.invitations_column_invitation(),
                  isRowHeader: true,
                },
                { id: 'grants', name: m.invitations_column_grants() },
                { id: 'status', name: m.invitations_column_status() },
                ...(showDate
                  ? [{ id: 'end', name: m.invitations_column_end() }]
                  : []),
                { id: 'actions', name: m.invitations_column_actions() },
              ]}
              items={items}
              rowId={({ item }) => invitationRowId(item)}
              renderCell={({ item, column }) => {
                if (column.id === 'status')
                  return (
                    <Badge variant="outline">{rowStatusLabel({ item })}</Badge>
                  );
                if (column.id === 'grants')
                  return (
                    <CutTooltip
                      content={<Grants item={item} />}
                      className="invitations-grants"
                    >
                      <Grants item={item} cut />
                    </CutTooltip>
                  );
                if (column.id === 'actions')
                  return <InvitationActions item={item} />;
                if (column.id === 'end')
                  return endLabel({ item, timeZone: churchTimezone });
                return (
                  <CutTooltip
                    content={<Addressee email={item.email} />}
                    className="invitations-email font-medium"
                  >
                    <span data-cut>
                      <Addressee email={item.email} />
                    </span>
                  </CutTooltip>
                );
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
