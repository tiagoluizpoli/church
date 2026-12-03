import { m } from '@church/i18n/messages';
import { compareInstants, now, parseInstant } from '@church/time';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useOnlineState } from '../hooks/use-online-state';
import { assignmentDayLabel } from '../lib/assignment-day-label';
import { cachedReadOptions, fetchAndCache } from '../lib/my-schedule-cache';
import { cachedMinistryScheduleSchema } from '../lib/my-schedule-schemas';
import { MinistryScheduleFilterBar } from './ministry-schedule-filter-bar';
import type {
  EventCardProps,
  EventView,
  MyMinistrySchedulePageProps,
  ScheduleCountsProps,
  ScheduleEvent,
  ScheduleRow,
  ShiftBlockProps,
  ShiftGroup,
  WhenInput,
} from './my-ministry-schedule-page.types';
import { MyScheduleBackLink } from './my-schedule-back-link';
import { CancelledBadge } from '@/components/cancelled-badge';
import { HeaderStatChip } from '@/components/header-stat-chip';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import { AnimatedNumber } from '@/features/home/components/animated-number';
import { STRUCK } from '@/lib/struck';
import { cn } from '@/lib/utils';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatTimeOf } from '@/shared/utils/church-time';
import { volunteerApi } from '@/utils/api-instances';

/** The page's read; the breadcrumb hook observes the same key. */
export const myMinistryScheduleKey = ({
  ministryId,
  cycleId,
}: Pick<MyMinistrySchedulePageProps, 'ministryId' | 'cycleId'>) =>
  ['my-ministry-schedule', ministryId, cycleId] as const;

/** `09:00–10:00` in the Church Timezone. */
function timeRange({ start, end, timeZone }: WhenInput): string {
  return `${formatTimeOf({ value: start, timeZone })}–${formatTimeOf({ value: end, timeZone })}`;
}

function openPlaces(count: number): string {
  return count === 1
    ? m.assignment_roster_open_one()
    : m.assignment_roster_open_other({ count });
}

/** Rows (one per place, server-ordered) folded into Shifts, Sectors and one line per Role. */
function groupRows(rows: ScheduleRow[]): ShiftGroup[] {
  const shifts = new Map<string, ShiftGroup>();
  for (const row of rows) {
    const shift = shifts.get(row.shiftId) ?? {
      shiftId: row.shiftId,
      label: row.shiftLabel,
      start: row.shiftStart,
      end: row.shiftEnd,
      cancelled: row.cancelled,
      yourAssignmentId: null,
      sectors: [],
    };
    shifts.set(row.shiftId, shift);
    if (row.isYou && row.assignmentId) {
      shift.yourAssignmentId = row.assignmentId;
    }
    let sector = shift.sectors.find(
      (candidate) => candidate.sectorName === row.sectorName,
    );
    if (!sector) {
      sector = { sectorName: row.sectorName, roles: [] };
      shift.sectors.push(sector);
    }
    let role = sector.roles.find(
      (candidate) => candidate.roleName === row.roleName,
    );
    if (!role) {
      role = { roleName: row.roleName, people: [], openCount: 0 };
      sector.roles.push(role);
    }
    if (row.volunteerDisplayName) {
      role.people.push({ name: row.volunteerDisplayName, isYou: row.isYou });
    } else {
      role.openCount += 1;
    }
  }
  return [...shifts.values()];
}

interface ToViewInput {
  event: ScheduleEvent;
  timeZone: string;
}

function toView({ event, timeZone }: ToViewInput): EventView {
  return {
    event,
    shifts: groupRows(event.rows),
    dayLabel: assignmentDayLabel({ startTime: event.start, timeZone }),
    past:
      compareInstants({
        left: parseInstant({ value: event.end }),
        right: now(),
      }) <= 0,
    yours: event.rows.some((row) => row.isYou),
    // A live Event can list no places here (its block cancelled and gone): that is not unstaffed.
    unstaffed:
      event.rows.length > 0 &&
      !event.rows.some((row) => row.volunteerDisplayName),
    openCount: event.rows.filter((row) => !row.volunteerDisplayName).length,
    next: false,
  };
}

function ScheduleCounts({ counts }: ScheduleCountsProps) {
  const chips = [
    ['yours', m.my_schedule_ministry_count_yours(), counts.yourShifts],
    ['dates', m.my_schedule_ministry_count_dates(), counts.events],
    ['open', m.my_schedule_ministry_count_open(), counts.openPlaces],
    ['people', m.my_schedule_ministry_count_people(), counts.people],
  ] as const;
  return (
    <div className="flex w-full flex-wrap items-center gap-2 xl:w-auto xl:justify-end">
      {chips.map(([id, label, value]) => (
        <HeaderStatChip
          key={id}
          testId={`ministry-schedule-${id}-chip`}
          label={label}
          value={<AnimatedNumber value={value} />}
        />
      ))}
    </div>
  );
}

/** Arriving from a Shift, its way back is on screen: scrolled to only when it starts below the fold. */
function revealWayBack(node: HTMLAnchorElement | null) {
  node?.scrollIntoView?.({ block: 'nearest' });
}

function ShiftBlock({
  shift,
  showTime,
  eventCancelled,
  timeZone,
  fromAssignmentId,
}: ShiftBlockProps) {
  const cameFrom =
    shift.yourAssignmentId !== null &&
    shift.yourAssignmentId === fromAssignmentId;
  const time = timeRange({ start: shift.start, end: shift.end, timeZone });
  return (
    <div className="@container flex flex-1 flex-col gap-2">
      {showTime || shift.label ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3
            className={cn(
              'font-semibold text-sm tabular-nums',
              shift.cancelled && STRUCK,
            )}
          >
            {time}
            {shift.label ? (
              <span className="font-normal text-muted-foreground">
                {' '}
                · {shift.label}
              </span>
            ) : null}
          </h3>
          {shift.cancelled && !eventCancelled ? <CancelledBadge /> : null}
        </div>
      ) : null}
      {shift.sectors.map((sector) => (
        <div key={sector.sectorName}>
          <p className="mb-0.5 font-semibold text-sm">{sector.sectorName}</p>
          <ul>
            {sector.roles.map((role) => (
              // A roomy Shift sets the Role in its own column so names line up; a narrow one stacks it above.
              <li
                key={role.roleName}
                className="grid @[26rem]:grid-cols-[5.5rem_1fr] @[26rem]:items-baseline gap-1 @[26rem]:gap-x-3 py-1 text-sm"
              >
                <span className="break-words @[26rem]:pt-0.5 text-muted-foreground">
                  {role.roleName}
                </span>{' '}
                {/* Wraps between names and before the empty seats, never inside one. */}
                <span className="flex flex-wrap items-center gap-1.5">
                  {role.people.map((person, index) => (
                    // Names can repeat within a role; order is stable per read.
                    // Each person a seat; the empty ones (below) dashed.
                    <span
                      key={index}
                      className={cn(
                        'radius-control inline-flex items-center whitespace-nowrap px-2 leading-6',
                        person.isYou
                          ? 'bg-primary/10 pr-0.5 ring-1 ring-primary/30'
                          : 'bg-muted',
                      )}
                    >
                      {/* The name alone in its element, so it reads (and matches) as itself. */}
                      <span
                        className={cn(person.isYou && 'font-semibold')}
                        aria-current={person.isYou ? 'true' : undefined}
                      >
                        {person.name}
                      </span>
                      {person.isYou ? (
                        <Badge className="ml-1.5">
                          {m.assignment_roster_you()}
                        </Badge>
                      ) : null}
                      {/* The seats show the separation; a screen reader hears it. */}
                      {index < role.people.length - 1 ? (
                        <span className="sr-only">, </span>
                      ) : null}
                    </span>
                  ))}
                  {role.openCount > 0 ? (
                    <span className="radius-control inline-flex items-center whitespace-nowrap border border-muted-foreground/45 border-dashed px-1.5 text-muted-foreground text-xs leading-5">
                      {role.people.length > 0 ? (
                        <span className="sr-only"> · </span>
                      ) : null}
                      {/* An empty seat: dashed, so a gap never reads as a name. */}
                      {openPlaces(role.openCount)}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {shift.yourAssignmentId ? (
        <Link
          to="/app/my-schedule/$assignmentId"
          params={{ assignmentId: shift.yourAssignmentId }}
          ref={cameFrom ? revealWayBack : undefined}
          className="radius-control -mx-1 mt-auto inline-flex min-h-11 items-center gap-1 self-start px-1 font-medium text-primary text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring md:min-h-0"
        >
          {/* The shift screen's link style: text that underlines, never a button slab. Back points back; onward points on. */}
          {cameFrom ? (
            <>
              <ChevronLeft aria-hidden="true" className="-ml-1 size-4" />
              {m.my_schedule_ministry_back_to_shift()}
            </>
          ) : (
            <>
              {m.my_schedule_ministry_see_shift()}
              <ChevronRight aria-hidden="true" className="size-4" />
            </>
          )}
        </Link>
      ) : null}
    </div>
  );
}

function EventBody({ view, timeZone, fromAssignmentId }: EventCardProps) {
  const { event, shifts, unstaffed, openCount } = view;
  if (unstaffed && !event.cancelled) {
    return (
      <p className="text-muted-foreground text-sm">
        {m.my_schedule_ministry_unstaffed()} · {openPlaces(openCount)}
      </p>
    );
  }
  return (
    <div
      className={cn(
        // Fills the card, so each Shift's link settles at the card's bottom.
        'flex flex-1 flex-col gap-4',
        // A wide card sets its Shifts side by side, so it stays as short as a one-Shift card.
        shifts.length > 1 && 'xl:grid xl:grid-cols-2 xl:gap-x-6 xl:gap-y-4',
      )}
    >
      {shifts.map((shift) => (
        <ShiftBlock
          key={shift.shiftId}
          shift={shift}
          showTime={shifts.length > 1}
          eventCancelled={event.cancelled}
          timeZone={timeZone}
          fromAssignmentId={fromAssignmentId}
        />
      ))}
    </div>
  );
}

/** One date: the day first (what people scan for), then who serves. */
function EventCard({ view, timeZone, fromAssignmentId }: EventCardProps) {
  const { event, shifts, dayLabel, past, yours, unstaffed, next } = view;
  // Bento: a staffed date with two Shifts takes two columns on wide screens.
  const wide = shifts.length > 1 && !unstaffed && !past;
  const cardId = `event-${event.eventId}`;
  // Several Shifts each head their own block with their time; one Shift's time heads the card.
  const times = (shifts.length > 1 ? [] : shifts)
    .map((shift) => timeRange({ start: shift.start, end: shift.end, timeZone }))
    .join(' · ');
  return (
    <section
      aria-labelledby={`${cardId}-title`}
      className={cn(
        'surface-panel workspace-panel flex flex-col gap-3',
        wide && 'xl:col-span-2',
        // Your dates carry the attention band's tint, so they read before the rest.
        yours && 'border-primary/35 ring-1 ring-primary/15',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id={`${cardId}-title`} className="min-w-0">
          <span
            className={cn(
              'block font-semibold text-lg tabular-nums leading-tight',
              past && 'text-muted-foreground',
            )}
          >
            {dayLabel}
          </span>{' '}
          <span
            className={cn(
              'block break-words font-medium text-base',
              event.cancelled && STRUCK,
            )}
          >
            {event.title}
          </span>
        </h2>
        {event.cancelled ? (
          <CancelledBadge />
        ) : next ? (
          <Badge variant="secondary">{m.my_schedule_ministry_next()}</Badge>
        ) : null}
      </div>
      {times || past ? (
        <p className="text-muted-foreground text-sm tabular-nums">
          {past
            ? [m.my_schedule_ministry_past(), times].filter(Boolean).join(' · ')
            : times}
        </p>
      ) : null}
      {shifts.length === 0 ? null : past ? (
        <details className="group">
          <summary className="radius-control -mx-2 flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-2 font-medium text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            {m.my_schedule_ministry_past_show()}
            <ChevronDown
              aria-hidden="true"
              className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
            />
          </summary>
          <div className="pt-2">
            <EventBody
              view={view}
              timeZone={timeZone}
              fromAssignmentId={fromAssignmentId}
            />
          </div>
        </details>
      ) : (
        <EventBody
          view={view}
          timeZone={timeZone}
          fromAssignmentId={fromAssignmentId}
        />
      )}
    </section>
  );
}

export function MyMinistrySchedulePage({
  ministryId,
  cycleId,
  fromAssignmentId,
  filters = {},
  onFiltersChange = () => {},
}: MyMinistrySchedulePageProps) {
  const { churchTimezone } = useTimezone();
  const isOnline = useOnlineState();
  const cacheKey = `ministry-schedule:${ministryId}:${cycleId}`;
  const callerScope = useCallerCapabilitiesScope();
  const { churchId = null, userId = null } = callerScope ?? {};
  // Offline only the stored, unfiltered copy exists, so the filters wait for the connection.
  const params = isOnline ? filters : {};
  const filtered = Object.values(params).some((value) => value !== undefined);
  const cacheScope =
    churchId && userId && !filtered ? { userId, churchId } : null;
  const cached = cachedReadOptions({
    scope: cacheScope,
    key: cacheKey,
    isOnline,
    schema: cachedMinistryScheduleSchema,
  });
  const query = useQuery({
    // The breadcrumb observes the unfiltered key; a filtered read gets its own.
    queryKey: filtered
      ? [...myMinistryScheduleKey({ ministryId, cycleId }), params]
      : myMinistryScheduleKey({ ministryId, cycleId }),
    queryFn: () =>
      fetchAndCache({
        scope: cacheScope,
        key: cacheKey,
        fetch: () =>
          volunteerApi.getMinistrySchedule(ministryId, {
            cycleId,
            ...params,
            mine: params.mine ? 'true' : undefined,
          }),
      }),
    ...cached,
    // A new filter keeps the last dates on screen, dimmed, until its read lands.
    placeholderData: filtered ? keepPreviousData : cached.placeholderData,
  });
  // A dead end has no cards, so it keeps the way back to the Shift you came from.
  const backLink = <MyScheduleBackLink assignmentId={fromAssignmentId} />;

  if (query.isPending) {
    return (
      <Pending label={m.my_schedule_ministry_loading()}>
        <WorkspacePage>
          <Skeleton className="radius-surface h-32 w-full" />
          <Skeleton className="radius-surface h-11 w-full" />
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <Skeleton className="radius-surface h-56" />
            <Skeleton className="radius-surface h-56" />
            <Skeleton className="radius-surface h-56" />
          </div>
        </WorkspacePage>
      </Pending>
    );
  }
  // Retained data stays on screen when a refetch fails; the full error is for no data.
  if (query.isError && !query.data) {
    // 404 is the concealed-scope refusal (another Ministry or unknown Cycle).
    const notAvailable =
      isAxiosError(query.error) && query.error.response?.status === 404;
    // Every dead end keeps the way back; only a failure (not a refusal) can be retried.
    return (
      <div className="space-y-4">
        {backLink}
        <Alert>
          <AlertDescription>
            {notAvailable
              ? m.my_schedule_ministry_unavailable()
              : m.my_schedule_ministry_load_failed()}
          </AlertDescription>
        </Alert>
        {notAvailable ? null : (
          <Button
            variant="outline"
            size="touch"
            onClick={() => query.refetch()}
          >
            {m.schedules_retry()}
          </Button>
        )}
      </div>
    );
  }

  const schedule = query.data;
  if (!schedule.published) {
    return (
      <div className="space-y-4">
        {backLink}
        <Alert>
          <AlertDescription>
            {m.my_schedule_ministry_unpublished()}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const views = schedule.events.map((event) =>
    toView({ event, timeZone: churchTimezone }),
  );
  // The first date still ahead marks where "now" is in the month.
  const nextView = views.find((view) => !view.past && !view.event.cancelled);
  if (nextView) nextView.next = true;
  return (
    <WorkspacePage>
      {/* The header leads; the way back to your Shift is its own card's link. */}
      <MyScheduleBackLink />
      <WorkspaceIntroPanel
        title={`${schedule.ministryName} · ${schedule.cycleName}`}
        description={m.my_schedule_ministry_description()}
        aside={<ScheduleCounts counts={schedule.counts} />}
      />
      {query.isRefetchError ? (
        <Alert>
          <AlertDescription>{m.my_schedule_refresh_failed()}</AlertDescription>
        </Alert>
      ) : null}
      {schedule.options.dates.length > 0 ? (
        <MinistryScheduleFilterBar
          filters={filters}
          options={schedule.options}
          timeZone={churchTimezone}
          disabled={!isOnline}
          onChange={onFiltersChange}
        />
      ) : null}
      {!filtered && views.length === 0 ? (
        <p className="surface-subtle radius-surface px-4 py-3 text-muted-foreground text-sm">
          {m.my_schedule_ministry_no_events()}
        </p>
      ) : views.length === 0 ? (
        <div className="space-y-2" role="status">
          <p className="text-muted-foreground">
            {m.my_schedule_ministry_empty_filtered()}
          </p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 md:min-h-0"
            onClick={() => onFiltersChange({})}
          >
            {m.invitations_clear_filters()}
          </Button>
        </div>
      ) : (
        <>
          {/* Date order reads across, then down; a row's cards share its height. */}
          <div
            className={cn(
              'grid gap-4 transition-opacity md:grid-cols-2 xl:grid-cols-3',
              query.isPlaceholderData && 'opacity-60',
            )}
            aria-busy={query.isPlaceholderData || undefined}
          >
            {views.map((view) => (
              <EventCard
                key={view.event.eventId}
                view={view}
                timeZone={churchTimezone}
                fromAssignmentId={fromAssignmentId}
              />
            ))}
          </div>
        </>
      )}
    </WorkspacePage>
  );
}
