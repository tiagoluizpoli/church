import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import type {
  BroadMinistryOptionsInput,
  FilterBarProps,
  PeopleDirectoryPageProps,
  PersonMinistry,
  PersonProps,
} from './people-directory-page.types';
import {
  FILTER_TOOLBAR_FILTERS,
  FILTER_TOOLBAR_SEARCH,
  FilterToolbar,
} from '@/components/filter-toolbar';
import { HeaderStatChip } from '@/components/header-stat-chip';
import { RowActions, RowViewAction } from '@/components/row-actions';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { CutTooltip } from '@/components/ui/tooltip';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import {
  accessRoleName,
  CHURCH_WIDE_ROLE_ORDER,
} from '@/features/core/people/components/access-roles';
import {
  PEOPLE_SEARCH_MAX_LENGTH,
  usePeopleList,
} from '@/features/core/people/people-queries';
import { useMediaQuery, XL_MEDIA_QUERY } from '@/hooks/use-media-query';
import type { ListPeople200Counts } from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { MinistrySelect } from '@/shared/components/ministry-select';
import type { MinistrySelectOption } from '@/shared/components/ministry-select.types';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { NO_MINISTRY } from '@/shared/people/people-query-keys';
import type { PeopleFilters } from '@/shared/people/people-query-keys.types';
import { PeopleTabs } from '@/shared/people/people-tabs';
import { useDropUnknownMinistry } from '@/shared/people/use-drop-unknown-ministry';
import './people-directory-page.css';

const ANY = 'any';
const SEARCH_DEBOUNCE_MS = 300;
const SKELETON_ROWS = [0, 1, 2];
const FIELD = 'flex flex-col gap-1';
const TRIGGER = 'min-h-11 w-full md:min-h-0 md:w-48';
const ACCESS_VALUES = [
  ...CHURCH_WIDE_ROLE_ORDER,
  'leader',
  'volunteer',
] as const;

/** "Todos os ministérios", and "Sem ministério" for who sees people in no Ministry: a leader never does. */
function broadMinistryOptions({
  seesNoMinistry,
}: BroadMinistryOptionsInput): MinistrySelectOption[] {
  const all = { value: ANY, label: m.people_filter_all_ministries() };
  return seesNoMinistry
    ? [all, { value: NO_MINISTRY, label: m.people_stat_without_ministry() }]
    : [all];
}

function accessLabel(value: string): string {
  if (value === 'leader') return m.ministry_access_level_leader();
  if (value === 'volunteer') return m.ministry_access_level_volunteer();
  return accessRoleName(value);
}

function ministryLabel({ name, ministryAccessLevel }: PersonMinistry): string {
  return ministryAccessLevel === 'leader'
    ? `${name} · ${accessLabel('leader')}`
    : name;
}

function PersonMinistries({ person }: PersonProps) {
  if (person.ministries.length === 0)
    return (
      <p className="text-muted-foreground text-sm">
        {m.people_no_ministries()}
      </p>
    );
  const labels = person.ministries.map((ministry) => ({
    id: ministry.id,
    text: ministryLabel(ministry),
  }));
  return (
    <CutTooltip
      content={labels.map((label) => <span key={label.id}>{label.text}</span>)}
      className="flex min-w-0 flex-wrap items-center gap-2 text-sm"
    >
      {labels.map((label) => (
        <Badge
          key={label.id}
          variant="outline"
          className="h-auto min-h-5 min-w-0 max-w-full shrink"
        >
          <span data-cut>{label.text}</span>
        </Badge>
      ))}
    </CutTooltip>
  );
}

/** The numbers beside the total, each shown only when somebody is in it. */
function statChips({
  admins,
  finance,
  leaders,
  volunteers,
  withoutMinistry,
}: ListPeople200Counts) {
  return [
    {
      testId: 'people-admins-chip',
      label: m.people_stat_admins(),
      value: admins,
    },
    {
      testId: 'people-finance-chip',
      label: m.people_stat_finance(),
      value: finance,
    },
    {
      testId: 'people-leaders-chip',
      label: m.people_stat_leaders(),
      value: leaders,
    },
    {
      testId: 'people-volunteers-chip',
      label: m.people_stat_volunteers(),
      value: volunteers,
    },
    {
      testId: 'people-no-ministry-chip',
      label: m.people_stat_without_ministry(),
      value: withoutMinistry,
    },
  ];
}

function personColumns(): DataTableColumn[] {
  return [
    { id: 'name', name: m.people_column_name(), isRowHeader: true },
    { id: 'email', name: m.people_column_email() },
    { id: 'ministries', name: m.people_column_ministries() },
    { id: 'actions', name: m.people_column_actions() },
  ];
}

function PersonAction({ person }: PersonProps) {
  return (
    <RowActions className="max-md:ml-auto md:w-full">
      <RowViewAction
        label={m.people_view_label({ name: person.name })}
        render={
          <Link to="/app/people/$memberId" params={{ memberId: person.id }} />
        }
      />
    </RowActions>
  );
}

function AccessBadges({ person }: PersonProps) {
  return (
    <>
      {person.isOwner ? (
        <Badge variant="secondary">{accessRoleName('owner')}</Badge>
      ) : null}
      {person.isAdmin ? (
        <Badge variant="secondary">{accessRoleName('admin')}</Badge>
      ) : null}
      {person.isFinance ? (
        <Badge variant="secondary">{accessRoleName('finance')}</Badge>
      ) : null}
    </>
  );
}

function PersonName({ person }: PersonProps) {
  return (
    <div data-slot="people-name" className="flex flex-wrap items-center gap-2">
      <span className="break-words font-medium text-base">{person.name}</span>
      <AccessBadges person={person} />
    </div>
  );
}

// The desktop row's cells: one line each, cut only when the table has no room (people-directory-page.css).

function PersonRowName({ person }: PersonProps) {
  return (
    <div
      data-slot="people-name"
      className="people-name flex items-center gap-2"
    >
      <CutTooltip content={person.name} className="min-w-0 font-medium">
        <span data-cut>{person.name}</span>
      </CutTooltip>
      <AccessBadges person={person} />
    </div>
  );
}

function PersonRowEmail({ person }: PersonProps) {
  return (
    <CutTooltip content={person.email} className="people-email">
      <span data-cut>{person.email}</span>
    </CutTooltip>
  );
}

function PersonRowMinistries({ person }: PersonProps) {
  if (person.ministries.length === 0)
    return <PersonMinistries person={person} />;
  const labels = person.ministries.map((ministry) => ({
    id: ministry.id,
    text: ministryLabel(ministry),
  }));
  return (
    <CutTooltip
      content={labels.map((label) => <span key={label.id}>{label.text}</span>)}
      className="people-ministries flex items-center gap-2"
    >
      {labels.map((label) => (
        <Badge key={label.id} variant="outline" className="min-w-0 shrink">
          <span data-cut>{label.text}</span>
        </Badge>
      ))}
    </CutTooltip>
  );
}

function FilterBar({ filters, options, onChange }: FilterBarProps) {
  const committed = filters.search ?? '';
  const [search, setSearch] = useState(committed);
  const [syncedSearch, setSyncedSearch] = useState(committed);
  // A URL change from outside (clear filters, back/forward) replaces the typed text; our own commit keeps it as typed.
  if (committed !== syncedSearch) {
    setSyncedSearch(committed);
    if (committed !== search.trim()) setSearch(committed);
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The latest filters and handler, so a pending debounce never applies stale ones and a parent re-render does not restart it.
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
  // Enter commits now and cancels the pending debounce, so it cannot fire after a click away.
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
  // Somebody in no Ministry is asked about with an empty Ministry: a leader never sees one.
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const seesNoMinistry = access.can({
    permission: 'core:people.view',
    record: { churchId, ministryId: null },
  });
  // One choice is no filter: a leader of one Ministry only ever sees that one.
  const showMinistry = seesNoMinistry || (options?.ministries.length ?? 0) > 1;
  const broadOptions = broadMinistryOptions({ seesNoMinistry });
  return (
    <form
      aria-label={m.people_filters_label()}
      className={FILTER_TOOLBAR_FILTERS}
      onSubmit={(event) => {
        event.preventDefault();
        commitSearch();
      }}
    >
      <div className={`${FIELD} ${FILTER_TOOLBAR_SEARCH}`}>
        <Label htmlFor="people-filter-search">{m.people_filter_search()}</Label>
        <Input
          id="people-filter-search"
          type="search"
          value={search}
          maxLength={PEOPLE_SEARCH_MAX_LENGTH}
          onChange={(event) => setSearch(event.target.value)}
          className="min-h-11 md:min-h-0"
        />
      </div>
      {showMinistry ? (
        <div className={FIELD}>
          <Label htmlFor="people-filter-ministry">
            {m.people_filter_ministry()}
          </Label>
          <MinistrySelect
            id="people-filter-ministry"
            className={TRIGGER}
            ministries={options?.ministries ?? []}
            broadOptions={broadOptions}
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
      <div className={FIELD}>
        <Label htmlFor="people-filter-access">{m.people_filter_access()}</Label>
        <Select
          value={filters.access ?? ANY}
          onValueChange={(value) =>
            onChange({
              ...filters,
              access:
                value === ANY ? undefined : (value as PeopleFilters['access']),
            })
          }
        >
          <SelectTrigger id="people-filter-access" className={TRIGGER}>
            <SelectValue>
              {filters.access
                ? accessLabel(filters.access)
                : m.invitations_filter_any()}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>{m.invitations_filter_any()}</SelectItem>
            {ACCESS_VALUES.map((value) => (
              <SelectItem key={value} value={value}>
                {accessLabel(value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </form>
  );
}

/** The Active Church's members within the caller's authority, filterable and paged by name. */
export function PeopleDirectoryPage({
  filters,
  onFiltersChange,
  pendingInvitations,
  invite,
}: PeopleDirectoryPageProps) {
  const query = usePeopleList({ filters });
  // Below 1280px the desktop table has no room for the e-mail; the person's own page has it.
  const showEmail = useMediaQuery(XL_MEDIA_QUERY);
  const columns = personColumns().filter(
    (column) => showEmail || column.id !== 'email',
  );
  useDropUnknownMinistry({ error: query.error, filters, onFiltersChange });
  // A refused refetch keeps React Query's previous pages; drop them so refused rows and options are not shown.
  const data =
    query.isError && !query.isFetchNextPageError ? undefined : query.data;
  const items = data?.pages.flatMap((page) => page.items) ?? [];
  const options = data?.pages[0]?.options;
  const counts = data?.pages[0]?.counts;
  const isFiltered = Boolean(
    filters.search || filters.ministryId || filters.access,
  );
  // A new filter set shows the previous rows only as placeholder data.
  const loading = query.isLoading || query.isPlaceholderData;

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
                testId="people-total-chip"
                label={m.people_stat_total()}
                value={counts.total}
              />
              {statChips(counts)
                .filter((chip) => chip.value > 0)
                .map((chip) => (
                  <HeaderStatChip key={chip.testId} {...chip} />
                ))}
            </div>
          ) : undefined
        }
      />
      <PeopleTabs pendingInvitations={pendingInvitations} />
      <FilterToolbar action={invite}>
        <FilterBar
          filters={filters}
          options={options}
          onChange={onFiltersChange}
        />
      </FilterToolbar>
      {query.isError && items.length === 0 ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center gap-3">
            <span>{m.people_load_failed()}</span>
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
          {/* The real table's header and 41px rows on desktop, the card height on mobile, so the list does not jump in. */}
          <CardContent>
            <Pending className="grid gap-3 md:gap-0" label={m.people_loading()}>
              <Skeleton className="hidden h-[41px] w-full md:block" />
              {SKELETON_ROWS.map((row) => (
                <Skeleton
                  key={row}
                  className="h-27 w-full md:mt-px md:h-[40px]"
                />
              ))}
            </Pending>
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <div className="space-y-2" role="status">
          <p className="text-muted-foreground">
            {isFiltered ? m.people_empty_filtered() : m.people_empty()}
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
              aria-label={m.people_list_label()}
              className="people-table"
              columns={columns}
              items={items}
              rowId={({ item }) => item.id}
              renderCell={({ item, column }) => {
                if (column.id === 'name')
                  return <PersonRowName person={item} />;
                if (column.id === 'email')
                  return <PersonRowEmail person={item} />;
                if (column.id === 'ministries')
                  return <PersonRowMinistries person={item} />;
                if (column.id === 'actions')
                  return <PersonAction person={item} />;
                return null;
              }}
              renderMobileCard={({ item }) => (
                <div className="surface-subtle flex items-start gap-3 p-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <PersonName person={item} />
                    <p className="break-all text-muted-foreground text-sm">
                      {item.email}
                    </p>
                    <PersonMinistries person={item} />
                  </div>
                  <div className="-my-2 -mr-2">
                    <PersonAction person={item} />
                  </div>
                </div>
              )}
            />
            {query.isFetchNextPageError ? (
              <Alert variant="destructive">
                <AlertDescription className="flex items-center gap-3">
                  <span>{m.people_load_failed()}</span>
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
                className="min-h-11 md:min-h-0"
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
