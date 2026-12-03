import { m } from '@church/i18n/messages';
import { compareInstants, now, parseInstant } from '@church/time';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useOnlineState } from '../hooks/use-online-state';
import {
  assignmentDayLabel,
  relativeDayName,
} from '../lib/assignment-day-label';
import { cachedReadOptions, fetchAndCache } from '../lib/my-schedule-cache';
import { cachedMinistryScheduleSchema } from '../lib/my-schedule-schemas';
import { MyScheduleBackLink } from './my-schedule-back-link';
import { CancelledBadge } from '@/components/cancelled-badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import type { GetMinistrySchedule200 } from '@/infrastructure/api/churchAPI.schemas';
import { STRUCK } from '@/lib/struck';
import { cn } from '@/lib/utils';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatTimeOf } from '@/shared/utils/church-time';
import { volunteerApi } from '@/utils/api-instances';

export interface MyMinistrySchedulePageProps {
  ministryId: string;
  cycleId: string;
  /** The Assignment the Volunteer came from; the way back returns there. */
  fromAssignmentId?: string;
}

type ScheduleEvent = GetMinistrySchedule200['events'][number];
type ScheduleRow = ScheduleEvent['rows'][number];

/** The page's read; the breadcrumb hook observes the same key. */
export const myMinistryScheduleKey = ({
  ministryId,
  cycleId,
}: Pick<MyMinistrySchedulePageProps, 'ministryId' | 'cycleId'>) =>
  ['my-ministry-schedule', ministryId, cycleId] as const;

interface WhenInput {
  start: string;
  end: string;
  timeZone: string;
}

/** `09:00–10:00` in the Church Timezone. */
function timeRange({ start, end, timeZone }: WhenInput): string {
  return `${formatTimeOf({ value: start, timeZone })}–${formatTimeOf({ value: end, timeZone })}`;
}

/** `Sun 22 Nov · 18:00–20:00`, the day and time format of My schedule. */
function dayAndTime({ start, end, timeZone }: WhenInput): string {
  const day =
    relativeDayName({ startTime: start, timeZone }) ??
    assignmentDayLabel({ startTime: start, timeZone });
  return `${day} · ${timeRange({ start, end, timeZone })}`;
}

interface PlaceGroup {
  sectorName: string;
  roleName: string;
  people: { name: string; isYou: boolean }[];
  openCount: number;
}

interface ShiftGroup {
  shiftId: string;
  label: string | null;
  start: string;
  end: string;
  cancelled: boolean;
  places: PlaceGroup[];
}

/** Rows (one per place, server-ordered) folded into Shifts, then into one line per Sector · Role. */
function groupRows(rows: ScheduleRow[]): ShiftGroup[] {
  const shifts = new Map<string, ShiftGroup>();
  for (const row of rows) {
    const shift = shifts.get(row.shiftId) ?? {
      shiftId: row.shiftId,
      label: row.shiftLabel,
      start: row.shiftStart,
      end: row.shiftEnd,
      cancelled: row.cancelled,
      places: [],
    };
    shifts.set(row.shiftId, shift);
    let place = shift.places.find(
      (candidate) =>
        candidate.sectorName === row.sectorName &&
        candidate.roleName === row.roleName,
    );
    if (!place) {
      place = {
        sectorName: row.sectorName,
        roleName: row.roleName,
        people: [],
        openCount: 0,
      };
      shift.places.push(place);
    }
    if (row.volunteerDisplayName) {
      place.people.push({ name: row.volunteerDisplayName, isYou: row.isYou });
    } else {
      place.openCount += 1;
    }
  }
  return [...shifts.values()];
}

function hasEnded(end: string): boolean {
  return (
    compareInstants({ left: parseInstant({ value: end }), right: now() }) <= 0
  );
}

interface TimeZoneProps {
  timeZone: string;
}

interface YourShiftsProps extends TimeZoneProps {
  events: ScheduleEvent[];
}

/** The reason anyone opens this page: their own shifts, each a way into its Assignment. */
function YourShifts({ events, timeZone }: YourShiftsProps) {
  const own = events.flatMap((event) =>
    event.rows
      .filter((row) => row.isYou && row.assignmentId)
      .map((row) => ({ event, row })),
  );
  if (own.length === 0) return null;
  return (
    <section
      aria-labelledby="your-shifts"
      className="surface-panel workspace-panel space-y-3"
    >
      <h2 id="your-shifts" className="workspace-section-title">
        {m.my_schedule_ministry_yours_heading()}
      </h2>
      <ul className="-mx-2 grid">
        {own.map(({ event, row }) => (
          <li key={row.assignmentId}>
            <Link
              to="/app/my-schedule/$assignmentId"
              params={{ assignmentId: row.assignmentId ?? '' }}
              className="group radius-control flex min-h-11 items-center gap-3 px-2 py-2 outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="min-w-0 flex-1 md:flex md:items-baseline md:gap-3">
                <span
                  className={cn(
                    'block whitespace-nowrap font-semibold text-sm tabular-nums',
                    row.cancelled && STRUCK,
                  )}
                >
                  {dayAndTime({
                    start: row.shiftStart,
                    end: row.shiftEnd,
                    timeZone,
                  })}
                </span>{' '}
                <span className="block break-words text-muted-foreground text-sm">
                  {event.title} ·{' '}
                  {m.my_schedule_ministry_sector_role({
                    sector: row.sectorName,
                    role: row.roleName,
                  })}
                </span>
              </span>
              {row.cancelled ? <CancelledBadge /> : null}
              <ChevronRight
                aria-hidden="true"
                className="size-5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface PlaceLineProps {
  place: PlaceGroup;
}

/** One line: who holds the Sector · Role, and how many places are still open. */
function PlaceLine({ place }: PlaceLineProps) {
  return (
    <li className="grid gap-x-4 gap-y-0.5 py-2 text-sm md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
      <span className="break-words text-muted-foreground">
        {m.my_schedule_ministry_sector_role({
          sector: place.sectorName,
          role: place.roleName,
        })}
      </span>
      <span className="break-words">
        {place.people.map((person, index) => (
          <span
            // Names can repeat within a place; order is stable per read.
            key={index}
            className={cn('inline', person.isYou && 'font-semibold')}
            aria-current={person.isYou ? 'true' : undefined}
          >
            {index > 0 ? ', ' : null}
            {person.name}
            {person.isYou ? (
              <Badge className="ml-1.5 align-middle">
                {m.assignment_roster_you()}
              </Badge>
            ) : null}
          </span>
        ))}
        {place.openCount > 0 ? (
          <span className="text-muted-foreground">
            {place.people.length > 0 ? ' · ' : null}
            {place.openCount === 1
              ? m.my_schedule_ministry_open_one()
              : m.my_schedule_ministry_open_many({ count: place.openCount })}
          </span>
        ) : null}
      </span>
    </li>
  );
}

interface EventSectionProps extends TimeZoneProps {
  event: ScheduleEvent;
}

function EventShifts({ event, timeZone }: EventSectionProps) {
  return (
    <div className="space-y-4">
      {groupRows(event.rows).map((shift) => (
        <section
          key={shift.shiftId}
          aria-labelledby={`shift-${shift.shiftId}`}
          className="space-y-1"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h4
              id={`shift-${shift.shiftId}`}
              className={cn(
                'font-semibold text-sm tabular-nums',
                shift.cancelled && STRUCK,
              )}
            >
              {timeRange({ start: shift.start, end: shift.end, timeZone })}
              {shift.label ? (
                <span className="font-normal text-muted-foreground">
                  {' '}
                  · {shift.label}
                </span>
              ) : null}
            </h4>
            {/* A cancelled Event already says it for all its Shifts. */}
            {shift.cancelled && !event.cancelled ? <CancelledBadge /> : null}
          </div>
          <ul className="divide-y divide-border/70">
            {shift.places.map((place) => (
              <PlaceLine
                key={`${place.sectorName}:${place.roleName}`}
                place={place}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function EventHeading({ event, timeZone }: EventSectionProps) {
  return (
    <span className="min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-2">
        <span
          className={cn(
            'break-words font-semibold text-base',
            event.cancelled && STRUCK,
          )}
        >
          {event.title}
        </span>
        {event.cancelled ? <CancelledBadge /> : null}
      </span>
      <span className="block text-muted-foreground text-sm tabular-nums">
        {dayAndTime({ start: event.start, end: event.end, timeZone })}
      </span>
    </span>
  );
}

/** An upcoming Event in full; one that already ended folds to its heading. */
function EventSection({ event, timeZone }: EventSectionProps) {
  const headingId = `event-${event.eventId}`;
  if (hasEnded(event.end)) {
    return (
      <details className="group surface-subtle radius-surface">
        <summary className="radius-surface flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <h3 id={headingId} className="contents">
            <EventHeading event={event} timeZone={timeZone} />
          </h3>
          <span className="shrink-0 text-muted-foreground text-sm">
            {m.my_schedule_ministry_past()}
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="px-4 pb-4">
          <EventShifts event={event} timeZone={timeZone} />
        </div>
      </details>
    );
  }
  return (
    <section
      aria-labelledby={headingId}
      className="surface-panel workspace-panel space-y-3"
    >
      <h3 id={headingId} className="flex">
        <EventHeading event={event} timeZone={timeZone} />
      </h3>
      <EventShifts event={event} timeZone={timeZone} />
    </section>
  );
}

export function MyMinistrySchedulePage({
  ministryId,
  cycleId,
  fromAssignmentId,
}: MyMinistrySchedulePageProps) {
  const { churchTimezone } = useTimezone();
  const isOnline = useOnlineState();
  const cacheKey = `ministry-schedule:${ministryId}:${cycleId}`;
  const callerScope = useCallerCapabilitiesScope();
  const { churchId = null, userId = null } = callerScope ?? {};
  const cacheScope = churchId && userId ? { userId, churchId } : null;
  const query = useQuery({
    queryKey: myMinistryScheduleKey({ ministryId, cycleId }),
    queryFn: () =>
      fetchAndCache({
        scope: cacheScope,
        key: cacheKey,
        fetch: () => volunteerApi.getMinistrySchedule(ministryId, { cycleId }),
      }),
    ...cachedReadOptions({
      scope: cacheScope,
      key: cacheKey,
      isOnline,
      schema: cachedMinistryScheduleSchema,
    }),
  });
  const backLink = <MyScheduleBackLink assignmentId={fromAssignmentId} />;

  if (query.isPending) {
    return (
      <Pending label={m.my_schedule_ministry_loading()}>
        <WorkspacePage>
          <Skeleton className="radius-surface h-32 w-full" />
          <Skeleton className="radius-surface h-28 w-full" />
          <Skeleton className="radius-surface h-64 w-full" />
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

  return (
    <WorkspacePage>
      {backLink}
      <WorkspaceIntroPanel
        title={`${schedule.ministryName} · ${schedule.cycleName}`}
        description={m.my_schedule_ministry_description()}
      />
      {query.isRefetchError ? (
        <Alert>
          <AlertDescription>{m.my_schedule_refresh_failed()}</AlertDescription>
        </Alert>
      ) : null}
      <YourShifts events={schedule.events} timeZone={churchTimezone} />
      <section aria-labelledby="full-schedule" className="space-y-3">
        <h2 id="full-schedule" className="workspace-section-title px-1">
          {m.my_schedule_ministry_all_heading()}
        </h2>
        {schedule.events.length === 0 ? (
          <p className="surface-subtle radius-surface px-4 py-3 text-muted-foreground text-sm">
            {m.my_schedule_ministry_no_events()}
          </p>
        ) : (
          schedule.events.map((event) => (
            <EventSection
              key={event.eventId}
              event={event}
              timeZone={churchTimezone}
            />
          ))
        )}
      </section>
    </WorkspacePage>
  );
}
