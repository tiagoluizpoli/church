import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  addCalendarDays,
  type CalendarDay,
  calendarDaysBetween,
  formatDayMonthShort,
  formatLongCalendarDay,
  formatMonthShort,
  formatWeekdayShort,
  now,
  parseCalendarDay,
  today,
  weekdayIndex,
} from '@lunalabs/time';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ChevronRight,
} from 'lucide-react';
import { useRef } from 'react';
import type {
  AgendaWeek,
  CheckDeadlineProps,
  DateTileProps,
  DeadlineCountdownProps,
  LongRangeInput,
  PendingChecksWidgetProps,
  RoleLineInput,
  SameDayInput,
  ServingActionsProps,
  UpcomingRowsInput,
  UpcomingShift,
  WeekLabelInput,
} from './my-serving-section.types';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { HomeEmpty } from '@/features/home/components/home-empty';
import type {
  HomeReadProps,
  HomeSectionProps,
} from '@/features/home/components/home-section-props';
import { HomeWidget } from '@/features/home/components/home-widget';
import { NextShiftTeam } from '@/features/home/components/next-shift-team';
import { PriorityCheckCard } from '@/features/home/components/priority-check';
import { RecentUpdatesWidget } from '@/features/home/components/recent-updates';
import { ServingStatsWidget } from '@/features/home/components/serving-stats';
import { ShiftLiveStatus } from '@/features/home/components/shift-live-status';
import { usePriority } from '@/features/home/hooks/use-priority';
import { useShiftLink } from '@/features/home/hooks/use-shift-link';
import {
  cachedHomeDashboardSchema,
  HOME_DASHBOARD_CACHE_KEY,
  type HomeDashboard,
  pickHomeDashboard,
} from '@/features/home/lib/home-dashboard-cache';
import { homeSectionQueryKey } from '@/features/home/lib/home-query-keys';
import { useOnlineState } from '@/features/volunteers/hooks/use-online-state';
import {
  cachedReadOptions,
  fetchAndCache,
} from '@/features/volunteers/lib/my-schedule-cache';
import { cn } from '@/lib/utils';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { dayOf, formatTimeOf } from '@/shared/utils/church-time';
import { volunteerApi } from '@/utils/api-instances';

/** A deadline this many Church days away (or fewer) gets the accent. */
const DEADLINE_SOON_DAYS = 3;

function useVolunteerDashboard({ churchId, userId }: HomeSectionProps) {
  const isOnline = useOnlineState();
  // Instant Home: the last read stays on this device (cleared on sign-out with My schedule's copies),
  // so a returning volunteer sees their shifts on the first frame while the read refreshes.
  const scope = { churchId, userId };
  return useQuery<HomeDashboard>({
    queryKey: homeSectionQueryKey({
      section: 'serving',
      churchId,
      userId,
      parts: ['dashboard'],
    }),
    queryFn: () =>
      fetchAndCache({
        scope,
        key: HOME_DASHBOARD_CACHE_KEY,
        fetch: async () =>
          pickHomeDashboard(await volunteerApi.getVolunteerDashboard()),
      }),
    meta: { showsOwnError: true },
    ...cachedReadOptions({
      scope,
      key: HOME_DASHBOARD_CACHE_KEY,
      isOnline,
      schema: cachedHomeDashboardSchema,
    }),
  });
}

export function usePendingChecks({
  churchId,
  userId,
  enabled = true,
}: HomeReadProps) {
  const query = useQuery({
    queryKey: homeSectionQueryKey({
      section: 'serving',
      churchId,
      userId,
      parts: ['availability-checks'],
    }),
    queryFn: () => volunteerApi.listAvailabilityChecks({ state: 'pending' }),
    meta: { showsOwnError: true },
    enabled,
  });
  const pending = query.data?.checks ?? [];
  return { query, pending };
}

/** `domingo, 22 de novembro · 09:00–12:00`; a window ending on a later day names that day too. */
function formatLongRange({ start, end, timeZone }: LongRangeInput): string {
  const locale = getLocale();
  const startDay = dayOf({ value: start, timeZone });
  const endDay = dayOf({ value: end, timeZone });
  const endLabel =
    startDay === endDay
      ? formatTimeOf({ value: end, timeZone })
      : `${formatLongCalendarDay({ day: endDay, locale })} · ${formatTimeOf({ value: end, timeZone })}`;
  return `${formatLongCalendarDay({ day: startDay, locale })} · ${formatTimeOf({ value: start, timeZone })}–${endLabel}`;
}

/** The role as one line; a sector named like its Ministry is said once. */
function roleLine({
  ministryName,
  sectorName,
  roleName,
}: RoleLineInput): string {
  return [
    ministryName,
    sectorName === ministryName ? null : sectorName,
    roleName,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The volunteer's other shifts on the next shift's day, so "do I serve twice?" is answered here. */
function sameDayShifts({ data, timeZone }: SameDayInput): UpcomingShift[] {
  const next = data?.nextAssignment;
  if (!next) return [];
  const day = dayOf({ value: next.startTime, timeZone });
  return (data?.upcomingAssignments ?? []).filter(
    (shift) =>
      shift.assignmentId !== next.assignmentId &&
      dayOf({ value: shift.startTime, timeZone }) === day,
  );
}

export function NextAssignmentWidget(props: HomeSectionProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const dashboard = useVolunteerDashboard(props);
  const next = dashboard.data?.nextAssignment;
  const shiftLink = useShiftLink(props);
  const titleRef = useRef<HTMLSpanElement>(null);
  const alsoThatDay = sameDayShifts({ data: dashboard.data, timeZone });
  return (
    <HomeWidget
      title={m.home_next_assignment()}
      icon={<CalendarClock aria-hidden className="size-4" />}
      tone="time"
      className="dash-next relative overflow-hidden"
      error={
        dashboard.isError
          ? {
              message: m.my_schedule_load_error(),
              retry: () => dashboard.refetch(),
            }
          : undefined
      }
    >
      {dashboard.isPending ? (
        <Pending label={m.my_schedule_loading()}>
          <Skeleton className="h-28 w-full" />
        </Pending>
      ) : next ? (
        // The shift, then its live countdown in a glass tile: a column at the right on a wide card, its foot on a phone.
        // The tile stays in the flow, so the card grows with whatever state the countdown is in.
        <div className="flex @xl:grid @xl:grid-cols-[1fr_12rem] flex-col @xl:gap-5 gap-4">
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-4">
              <DateTile
                day={dayOf({ value: next.startTime, timeZone })}
                size="hero"
              />
              <div className="min-w-0 space-y-0.5">
                <Link
                  to="/app/my-schedule/$assignmentId"
                  params={{ assignmentId: next.assignmentId }}
                  {...shiftLink({ assignmentId: next.assignmentId, titleRef })}
                  className="inline-flex items-center text-balance font-semibold text-2xl tracking-tight hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span ref={titleRef} data-morph-title>
                    {next.eventTitle}
                  </span>
                </Link>
                <p>
                  {formatLongRange({
                    start: next.startTime,
                    end: next.endTime,
                    timeZone,
                  })}
                </p>
                <p className="flex flex-wrap items-center gap-2 text-muted-foreground text-sm">
                  {roleLine(next)}
                  {/* Status only: asking for (or withdrawing) a swap happens on the shift page. */}
                  {next.swapRequested ? (
                    <Badge variant="secondary">
                      {m.my_schedule_swap_requested()}
                    </Badge>
                  ) : null}
                  {next.replacing ? (
                    <Badge variant="outline">{m.my_schedule_replacing()}</Badge>
                  ) : null}
                </p>
              </div>
            </div>
            {alsoThatDay.length > 0 ? (
              <div className="surface-subtle flex flex-wrap items-center gap-x-3 px-3 py-0.5">
                <p className="font-medium text-muted-foreground text-sm">
                  {m.home_same_day()}
                </p>
                {alsoThatDay.map((shift) => (
                  <Link
                    key={shift.assignmentId}
                    to="/app/my-schedule/$assignmentId"
                    params={{ assignmentId: shift.assignmentId }}
                    {...shiftLink({ assignmentId: shift.assignmentId })}
                    className="radius-control -mx-1 flex min-h-11 items-center gap-2 px-1 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="font-semibold tabular-nums">
                      {formatTimeOf({ value: shift.startTime, timeZone })}–
                      {formatTimeOf({ value: shift.endTime, timeZone })}
                    </span>
                    <span data-morph-title className="min-w-0 truncate">
                      {shift.eventTitle === next.eventTitle
                        ? shift.roleName
                        : `${shift.eventTitle} · ${shift.roleName}`}
                    </span>
                    {shift.swapRequested ? (
                      <Badge variant="secondary" className="ml-auto">
                        {m.my_schedule_swap_requested()}
                      </Badge>
                    ) : null}
                    {shift.replacing ? (
                      <Badge
                        variant="outline"
                        className={shift.swapRequested ? undefined : 'ml-auto'}
                      >
                        {m.my_schedule_replacing()}
                      </Badge>
                    ) : null}
                  </Link>
                ))}
              </div>
            ) : null}
            <NextShiftTeam {...props} assignmentId={next.assignmentId} />
          </div>
          {/* The countdown and the way in share the glass tile, as Priority's request does. */}
          <div className="dash-stub radius-surface flex flex-col items-center gap-4 p-5 text-center">
            {/* The countdown fills the tile, centred; the way in sits at its foot. */}
            <div className="flex flex-1 items-center justify-center">
              <ShiftLiveStatus
                stacked
                startTime={next.startTime}
                endTime={next.endTime}
                timeZone={timeZone}
              />
            </div>
            <Link
              to="/app/my-schedule/$assignmentId"
              params={{ assignmentId: next.assignmentId }}
              {...shiftLink({ assignmentId: next.assignmentId, titleRef })}
              className={cn(
                buttonVariants({ size: 'touch' }),
                'dash-cta w-full',
              )}
            >
              {m.home_open_assignment()}
            </Link>
          </div>
        </div>
      ) : (
        <HomeEmpty
          icon={CalendarClock}
          tone="time"
          title={m.home_next_empty_title()}
        >
          {m.home_next_empty_body()}
        </HomeEmpty>
      )}
    </HomeWidget>
  );
}

function CheckDeadline({ check, churchDay }: CheckDeadlineProps) {
  if (!check.answerBy) return null;
  const answerBy = parseCalendarDay({ value: check.answerBy.slice(0, 10) });
  const date = formatLongCalendarDay({ day: answerBy, locale: getLocale() });
  const overdue = answerBy < churchDay;
  const soon =
    !overdue &&
    answerBy <= addCalendarDays({ day: churchDay, days: DEADLINE_SOON_DAYS });
  return (
    <>
      <span
        className={cn(
          'block text-sm',
          overdue
            ? 'font-medium text-destructive'
            : soon
              ? 'font-medium text-amber-700 dark:text-amber-400'
              : 'text-muted-foreground',
        )}
      >
        <time dateTime={check.answerBy}>
          {overdue
            ? m.availability_list_overdue({ date })
            : m.availability_list_answer_by({ date })}
        </time>
      </span>
      {overdue ? null : (
        <DeadlineCountdown
          daysLeft={calendarDaysBetween({ start: churchDay, end: answerBy })}
        />
      )}
    </>
  );
}

/** The longest countdown drawn tick by tick; a further deadline is not urgent. */
const COUNTDOWN_MAX_TICKS = 14;

/** One tick per day left to answer, the deadline's tick the strongest; amber in the last days. */
function DeadlineCountdown({ daysLeft }: DeadlineCountdownProps) {
  const soon = daysLeft <= DEADLINE_SOON_DAYS;
  const ticks = Math.min(daysLeft + 1, COUNTDOWN_MAX_TICKS);
  return (
    <span className="mt-1 flex items-center gap-2 text-xs">
      <span aria-hidden className="flex gap-0.5">
        {Array.from({ length: ticks }, (_, i) => (
          <span
            key={i}
            className={cn(
              'radius-check h-1.5 w-2.5',
              soon
                ? i === ticks - 1
                  ? 'bg-amber-600'
                  : 'bg-amber-500/60'
                : i === ticks - 1
                  ? 'bg-primary/70'
                  : 'bg-primary/25',
            )}
          />
        ))}
      </span>
      <span
        className={cn(
          'tabular-nums',
          soon
            ? 'font-medium text-amber-700 dark:text-amber-400'
            : 'text-muted-foreground',
        )}
      >
        {daysLeft === 0
          ? m.home_deadline_last_day()
          : daysLeft === 1
            ? m.home_deadline_one_day_left()
            : m.home_deadline_days_left({ count: daysLeft })}
      </span>
    </span>
  );
}

export function PendingChecksWidget({
  excludeCheckId,
  ...props
}: PendingChecksWidgetProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const churchDay = today({ instant: now(), timeZone });
  const { query, pending: all } = usePendingChecks(props);
  const pending = all.filter(({ id }) => id !== excludeCheckId);
  return (
    <HomeWidget
      title={m.home_pending_checks()}
      icon={<CalendarCheck aria-hidden className="size-4" />}
      tone="answer"
      action={
        pending.length ? (
          <Badge className="tabular-nums">{pending.length}</Badge>
        ) : null
      }
      error={
        query.isError
          ? {
              message: m.availability_list_error(),
              retry: () => query.refetch(),
            }
          : undefined
      }
    >
      {query.isPending ? (
        <Pending label={m.availability_list_loading()}>
          <Skeleton className="h-28 w-full" />
        </Pending>
      ) : pending.length === 0 ? (
        <HomeEmpty
          icon={CalendarCheck}
          tone="answer"
          title={m.home_checks_empty_title()}
        >
          {m.home_checks_empty_body()}
        </HomeEmpty>
      ) : (
        <ul className="space-y-2">
          {pending.map((check) => (
            <li key={check.id}>
              <Link
                to="/app/availability/$checkId"
                params={{ checkId: check.id }}
                className="radius-control group flex min-h-14 items-center gap-3 border px-3 py-2.5 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="dash-chip size-9 shrink-0" data-tone="answer">
                  <CalendarCheck aria-hidden className="size-4.5" />
                </span>
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="block truncate font-medium">
                    {check.ministryName} · {check.cycleName}
                  </span>
                  <CheckDeadline check={check} churchDay={churchDay} />
                </span>
                <span className="sr-only">{m.home_answer_availability()}</span>
                <ChevronRight
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </HomeWidget>
  );
}

/**
 * Upcoming shifts other than those the next-shift card already shows (the
 * next one and any others that day); server order is kept.
 */
function upcomingRows({ data, timeZone }: UpcomingRowsInput) {
  const next = data?.nextAssignment;
  const nextDay = next ? dayOf({ value: next.startTime, timeZone }) : null;
  return (data?.upcomingAssignments ?? []).filter(
    (shift) => dayOf({ value: shift.startTime, timeZone }) !== nextDay,
  );
}

/**
 * The volunteer's Home in two columns: the live next shift, the agenda after
 * it and their serving in numbers on the left; their availability request,
 * what else to answer and notifications on the right. A phone reads it in
 * attention order: next shift, the request, what else to answer,
 * notifications, the agenda, their serving. Every card shows, empty or not,
 * so the page keeps its shape and says what will arrive where.
 */
export function ServingActionsWidget({
  capacities,
  ...props
}: ServingActionsProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const dashboard = useVolunteerDashboard(props);
  const { query: checks, pending } = usePendingChecks(props);
  const priority = usePriority({ ...props, capacities });
  // The caller's most urgent request gets its own card; the list holds the rest.
  const priorityCheck =
    priority?.kind === 'check-pending' || priority?.kind === 'check-overdue'
      ? priority
      : undefined;
  const otherChecks = pending.filter(
    ({ id }) => id !== priorityCheck?.check.id,
  );
  // An empty list only says "nothing open" when there is no request card above it.
  const showChecks = !priorityCheck || otherChecks.length > 0 || checks.isError;
  return (
    // Columns become flat on a phone (display: contents), so `order` sets the reading order there.
    <div className="grid gap-4 lg:grid-cols-8 lg:items-start">
      <div className="contents lg:col-span-5 lg:flex lg:flex-col lg:gap-4">
        <div className="order-1 min-w-0">
          <NextAssignmentWidget {...props} />
        </div>
        {/* A failed read drops the agenda; the next-shift card owns the retry. */}
        {dashboard.isError ? null : (
          <div className="order-5 min-w-0">
            <UpcomingAssignmentsWidget {...props} />
          </div>
        )}
        {dashboard.data ? (
          <div className="order-6 min-w-0">
            <ServingStatsWidget data={dashboard.data} timeZone={timeZone} />
          </div>
        ) : null}
      </div>
      <div className="contents lg:col-span-3 lg:flex lg:flex-col lg:gap-4">
        {priorityCheck ? (
          <div className="order-2 min-w-0">
            <PriorityCheckCard
              check={priorityCheck.check}
              overdue={priorityCheck.kind === 'check-overdue'}
            />
          </div>
        ) : null}
        {showChecks ? (
          <div className="order-3 min-w-0">
            <PendingChecksWidget
              {...props}
              excludeCheckId={priorityCheck?.check.id}
            />
          </div>
        ) : null}
        <div className="order-4 min-w-0">
          <RecentUpdatesWidget {...props} />
        </div>
      </div>
    </div>
  );
}

/** A calendar-leaf date: month and day stacked, so a list of dates scans at a glance. */
function DateTile({ day, size }: DateTileProps) {
  const month = formatMonthShort({ day, locale: getLocale() });
  return (
    <span
      aria-hidden
      className={cn(
        'radius-control flex shrink-0 flex-col items-center overflow-hidden border bg-card',
        size === 'hero' ? 'w-20 shadow-sm' : size === 'large' ? 'w-16' : 'w-12',
      )}
    >
      <span
        className={cn(
          'w-full py-0.5 text-center font-medium text-xs uppercase',
          size === 'hero'
            ? 'bg-primary text-primary-foreground'
            : 'bg-primary/10 text-primary',
        )}
      >
        {month}
      </span>
      <span
        className={cn(
          'font-semibold tabular-nums',
          size === 'hero'
            ? 'text-4xl leading-14'
            : size === 'large'
              ? 'text-3xl leading-11'
              : 'text-lg leading-7',
        )}
      >
        {Number(day.slice(8))}
      </span>
    </span>
  );
}

/** "Esta semana", "Próxima semana", then "Semana de 20 dez": weeks start on Sunday. */
function weekLabel({ day, churchDay }: WeekLabelInput): string {
  const weekStart = (value: CalendarDay) =>
    addCalendarDays({ day: value, days: -weekdayIndex({ day: value }) });
  const weeks =
    calendarDaysBetween({ start: weekStart(churchDay), end: weekStart(day) }) /
    7;
  if (weeks === 0) return m.home_agenda_this_week();
  if (weeks === 1) return m.home_agenda_next_week();
  return m.home_agenda_week_of({
    date: formatDayMonthShort({ day: weekStart(day), locale: getLocale() }),
  });
}

/**
 * The one forward view of what comes after the next shift: by week, then by
 * day, each shift a line that opens it. Nothing here repeats the next-shift card.
 */
export function UpcomingAssignmentsWidget(props: HomeSectionProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const dashboard = useVolunteerDashboard(props);
  const shiftLink = useShiftLink(props);
  const churchDay = today({ instant: now(), timeZone });
  const weeks: AgendaWeek[] = [];
  // Earliest first (server order), so weeks and days come out grouped.
  for (const shift of upcomingRows({ data: dashboard.data, timeZone })) {
    const day = dayOf({ value: shift.startTime, timeZone });
    const label = weekLabel({ day, churchDay });
    let week = weeks.at(-1);
    if (week?.label !== label) {
      week = { label, days: [] };
      weeks.push(week);
    }
    let agendaDay = week.days.at(-1);
    if (agendaDay?.day !== day) {
      agendaDay = { day, shifts: [] };
      week.days.push(agendaDay);
    }
    agendaDay.shifts.push(shift);
  }
  return (
    <HomeWidget
      title={m.home_upcoming_assignments()}
      icon={<CalendarDays aria-hidden className="size-4" />}
      tone="agenda"
      loading={dashboard.isPending}
      action={
        <Link
          to="/app/my-schedule"
          className="-my-3 inline-flex min-h-11 items-center underline"
        >
          {m.home_see_all()}
        </Link>
      }
    >
      {weeks.length === 0 ? (
        <HomeEmpty
          icon={CalendarDays}
          tone="agenda"
          title={m.home_agenda_empty_title()}
        >
          {m.home_agenda_empty_body()}
        </HomeEmpty>
      ) : (
        <div className="grid gap-4">
          {weeks.map((week) => (
            <section key={week.label} className="grid gap-1">
              <h4 className="font-medium text-muted-foreground text-sm">
                {week.label}
              </h4>
              <ul className="grid divide-y">
                {week.days.map(({ day, shifts }) => (
                  <li key={day} className="flex items-start gap-3 py-2">
                    <span className="dash-day radius-control flex w-12 shrink-0 flex-col items-center py-1">
                      <span className="font-medium text-muted-foreground text-xs uppercase">
                        {formatWeekdayShort({
                          day,
                          locale: getLocale(),
                        }).replace('.', '')}
                      </span>
                      <span className="font-semibold text-xl tabular-nums leading-7">
                        {Number(day.slice(8))}
                      </span>
                    </span>
                    <span className="grid min-w-0 flex-1">
                      {shifts.map((shift) => (
                        <Link
                          key={shift.assignmentId}
                          to="/app/my-schedule/$assignmentId"
                          params={{ assignmentId: shift.assignmentId }}
                          {...shiftLink({ assignmentId: shift.assignmentId })}
                          className="radius-control -mx-2 flex min-h-11 flex-wrap items-center gap-x-2 px-2 py-1 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <span className="font-semibold tabular-nums">
                            {formatTimeOf({ value: shift.startTime, timeZone })}
                            –{formatTimeOf({ value: shift.endTime, timeZone })}
                          </span>
                          <span data-morph-title className="min-w-0 truncate">
                            {shift.eventTitle}
                          </span>
                          <span className="text-muted-foreground text-sm">
                            {shift.sectorName} · {shift.roleName}
                          </span>
                          {shift.swapRequested ? (
                            <Badge variant="secondary">
                              {m.my_schedule_swap_requested()}
                            </Badge>
                          ) : null}
                        </Link>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </HomeWidget>
  );
}
