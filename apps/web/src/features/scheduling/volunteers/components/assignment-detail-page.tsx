import { m } from '@church/i18n/messages';
import { compareInstants, now, parseInstant, today } from '@lunalabs/time';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronRight,
  Circle,
} from 'lucide-react';
import { useState } from 'react';
import {
  assignmentDayLabel,
  relativeDayName,
  startsIn,
} from '../lib/assignment-day-label';
import {
  assignmentDetailCacheKey,
  fetchAssignmentDetail,
} from '../lib/assignment-detail-read';
import { cachedReadOptions } from '../lib/my-schedule-cache';
import { cachedAssignmentDetailSchema } from '../lib/my-schedule-schemas';
import type { CachedAssignmentDetail } from '../lib/my-schedule-schemas.types';
import type {
  AssignmentDetailPageProps,
  AssignmentViewProps,
  IntroLineInput,
  ReplacingStatusProps,
  RosterProps,
  RosterRowProps,
  ShiftTiming,
  SwapActionProps,
  SwapBannerProps,
  SwapProgressProps,
  SwapStatusProps,
  WhenInput,
  WhenValueProps,
} from './assignment-detail-page.types';
import { MyScheduleBackLink } from './my-schedule-back-link';
import { MyScheduleOfflineBanner } from './my-schedule-offline-banner';
import { RosterSeats } from './roster-seats';
import { SwapRequestSheet } from './swap-request-sheet';
import { SwapWithdrawButton } from './swap-withdraw-button';
import { HeaderStatChip } from '@/components/header-stat-chip';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import { useSchedulingLocked } from '@/features/scheduling/hooks/use-scheduling-locked';
import { arrivalLabel } from '@/features/scheduling/utils/arrival-label';
import { cn } from '@/lib/utils';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useOnlineState } from '@/shared/hooks/use-online-state';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { dayOf, formatTimeOf } from '@/shared/utils/church-time';
import {
  SHIFT_PANEL_TRANSITION,
  SHIFT_TITLE_TRANSITION,
} from '@/shared/utils/view-transition-names';

/** Volunteer controls: 44px to the thumb, the 32px desktop density from md. */
const TOUCH_TO_DESKTOP = 'min-h-11 md:min-h-0';

/** Open needs attention (amber), covered is settled (green); the rest are neutral. */
const swapTone = {
  open: 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-100',
  covered:
    'border-green-600/30 bg-green-600/8 text-green-800 dark:text-green-200',
  kept: 'surface-subtle',
  expired: 'surface-subtle',
};

function shiftTiming({
  startTime,
  endTime,
}: CachedAssignmentDetail): ShiftTiming {
  const at = now();
  const ended =
    compareInstants({ left: parseInstant({ value: endTime }), right: at }) <= 0;
  if (ended) return 'past';
  const started =
    compareInstants({ left: parseInstant({ value: startTime }), right: at }) <=
    0;
  return started ? 'running' : 'upcoming';
}

/** The My schedule list's day and time, plus the year once it is not this one. */
function shiftWhen({ detail, timeZone }: WhenInput): string {
  const { startTime, endTime } = detail;
  const relative = relativeDayName({ startTime, timeZone });
  const year = dayOf({ value: startTime, timeZone }).slice(0, 4);
  const thisYear = today({ instant: now(), timeZone }).slice(0, 4);
  const day =
    relative ??
    `${assignmentDayLabel({ startTime, timeZone })}${year === thisYear ? '' : ` ${year}`}`;
  return `${day} · ${formatTimeOf({ value: startTime, timeZone })}–${formatTimeOf({ value: endTime, timeZone })}`;
}

/** One sentence that says where the Volunteer serves, naming the Ministry only when it adds something. */
function introLine({ detail, past }: IntroLineInput) {
  const { roleName: role, sectorName: sector, ministryName: ministry } = detail;
  // A cover took them off: name the spot, never "you serve as".
  if (detail.leftSchedule)
    return ministry === sector
      ? m.assignment_intro_left({ role, sector })
      : m.assignment_intro_left_ministry({ role, sector, ministry });
  if (ministry === sector)
    return past
      ? m.assignment_intro_past({ role, sector })
      : m.assignment_intro_upcoming({ role, sector });
  return past
    ? m.assignment_intro_past_ministry({ role, sector, ministry })
    : m.assignment_intro_upcoming_ministry({ role, sector, ministry });
}

/** The time, then how soon (primary) or that it is over (muted). */
function WhenValue({ when, arrival, timing, countdown }: WhenValueProps) {
  const state =
    timing === 'past' ? (
      <span className="font-normal text-muted-foreground">
        {m.assignment_status_past()}
      </span>
    ) : timing === 'running' ? (
      <span className="text-primary">{m.assignment_status_running()}</span>
    ) : countdown ? (
      <span className="text-primary">{countdown}</span>
    ) : null;
  return (
    <>
      <span className="tabular-nums">{when}</span>
      {arrival ? (
        <>
          <span aria-hidden="true">{'\u00a0· '}</span>
          <span className="tabular-nums">{arrival}</span>
        </>
      ) : null}
      {state ? (
        <>
          <span aria-hidden="true">{'\u00a0· '}</span>
          {state}
        </>
      ) : null}
    </>
  );
}

/**
 * Below the header, never in it: the header only informs. From md a quiet
 * row with the why; on phones the same button is a fixed bar in thumb reach.
 * Fixed, not sticky: the shell's main grows with its content.
 */
function SwapAction({ disabled, onAsk, askAgain }: SwapActionProps) {
  return (
    <section
      aria-labelledby="swap-ask-prompt"
      className="surface-subtle flex items-center justify-between gap-4 px-4 py-3 max-md:contents"
    >
      {/* After a kept request the line stays in view on phones too: it says they may ask again. */}
      <p
        id="swap-ask-prompt"
        className={cn(
          'text-muted-foreground text-sm',
          askAgain ? 'max-md:-mt-2' : 'max-md:sr-only',
        )}
      >
        {askAgain ? m.swap_ask_again_prompt() : m.swap_ask_prompt()}
      </p>
      <div className="max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-10 max-md:border-t max-md:bg-background max-md:px-(--workspace-pad-x) max-md:pt-3 max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button
          className={cn('w-full md:w-auto', TOUCH_TO_DESKTOP)}
          disabled={disabled}
          onClick={onAsk}
        >
          <ArrowLeftRight aria-hidden="true" />
          {m.swap_ask()}
        </Button>
      </div>
    </section>
  );
}

/** Sent, the leader looking only when they chose to share it, then the outcome. */
function SwapProgress({ outcome, lookingLeaderName }: SwapProgressProps) {
  const steps = [
    { label: m.swap_progress_sent(), done: true },
    ...(lookingLeaderName
      ? [
          {
            label: m.swap_progress_looking({ leader: lookingLeaderName }),
            done: true,
          },
        ]
      : []),
    outcome === 'kept'
      ? { label: m.swap_progress_kept(), done: true }
      : outcome === 'covered'
        ? { label: m.swap_progress_covered(), done: true }
        : { label: m.swap_progress_decision(), done: false },
  ];
  return (
    <ol
      aria-label={m.swap_progress_label()}
      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
    >
      {steps.map((step, index) => {
        const Icon = step.done ? CheckCircle2 : Circle;
        return (
          <li
            key={step.label}
            aria-current={step.done ? undefined : 'step'}
            className="flex items-center gap-1.5"
          >
            {index > 0 ? (
              <ChevronRight aria-hidden="true" className="size-4 opacity-60" />
            ) : null}
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            <span className={cn(!step.done && 'font-medium')}>
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function SwapBanner({
  headingId = 'swap-requested',
  tone,
  title,
  icon: Icon,
  children,
}: SwapBannerProps) {
  return (
    <section
      aria-labelledby={headingId}
      className={cn('radius-surface flex gap-3 border p-4', tone)}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 flex-1 space-y-2">
        <p id={headingId} className="font-semibold">
          {title}
        </p>
        {children}
      </div>
    </section>
  );
}

function SwapStatus({ detail, timeZone }: SwapStatusProps) {
  const { swapRequest, leaderName: leader } = detail;
  const isLocked = useSchedulingLocked();
  if (!swapRequest || swapRequest.status === 'withdrawn') return null;
  const {
    status,
    note: reason,
    reply,
    keptAt,
    lookingLeaderName,
  } = swapRequest;
  // Whoever shared that they are looking is who will decide, so name them over the Ministry leader.
  const decider = lookingLeaderName ?? leader;
  if (status === 'open')
    return (
      <SwapBanner
        tone={swapTone.open}
        title={m.swap_sent_title()}
        icon={ArrowLeftRight}
      >
        <SwapProgress outcome={null} lookingLeaderName={lookingLeaderName} />
        <p className="text-sm">
          {decider
            ? m.swap_still_scheduled_leader({ leader: decider })
            : m.swap_still_scheduled()}
        </p>
        {keptAt ? (
          <p className="text-sm">
            {m.swap_earlier_kept({
              date: assignmentDayLabel({ startTime: keptAt, timeZone }),
            })}
          </p>
        ) : null}
        {reason ? (
          <blockquote className="radius-control whitespace-pre-line break-words border border-current/20 bg-background/70 px-3 py-2 text-sm">
            {reason}
          </blockquote>
        ) : null}
        {/* Read-only once a cover took them off; while it can be undone it reads as sent. */}
        {detail.leftSchedule || isLocked ? null : (
          <div className="pt-1">
            <SwapWithdrawButton assignmentId={detail.assignmentId} />
          </div>
        )}
      </SwapBanner>
    );
  if (status === 'kept')
    return (
      <SwapBanner
        tone={swapTone.kept}
        title={leader ? m.swap_kept_leader({ leader }) : m.swap_kept()}
        icon={CheckCircle2}
      >
        <SwapProgress outcome="kept" />
        {reply ? (
          <p className="whitespace-pre-line break-words text-sm">
            {m.swap_kept_reply({ reply })}
          </p>
        ) : null}
      </SwapBanner>
    );
  if (status === 'covered' && detail.leftSchedule)
    return (
      <SwapBanner
        tone={swapTone.covered}
        title={m.swap_left_title()}
        icon={CheckCircle2}
      >
        <SwapProgress outcome="covered" />
        {reply ? (
          <p className="whitespace-pre-line break-words text-sm">
            {m.swap_kept_reply({ reply })}
          </p>
        ) : null}
      </SwapBanner>
    );
  return (
    <SwapBanner
      tone={swapTone[status]}
      title={
        status === 'covered'
          ? m.swap_covered({ role: detail.roleName, sector: detail.sectorName })
          : m.swap_expired()
      }
      icon={status === 'covered' ? CheckCircle2 : ArrowLeftRight}
    />
  );
}

/** A cover put them in: who arranged it and the leader's message, never who asked or why. */
function ReplacingStatus({ detail }: ReplacingStatusProps) {
  const { replacing } = detail;
  if (!replacing || detail.leftSchedule) return null;
  const { arrangedByName: leader, message } = replacing;
  return (
    <SwapBanner
      headingId="swap-replacing"
      tone="surface-subtle"
      title={m.swap_replacing_title()}
      icon={ArrowLeftRight}
    >
      {leader ? (
        <p className="text-sm">{m.swap_replacing_arranged({ leader })}</p>
      ) : null}
      {message ? (
        <blockquote className="radius-control whitespace-pre-line break-words border border-current/20 bg-background/70 px-3 py-2 text-sm">
          {message}
        </blockquote>
      ) : null}
    </SwapBanner>
  );
}

/** One Role's seats, as on the full schedule. */
function RosterRow({ group }: RosterRowProps) {
  return (
    <li className="grid gap-1.5 py-3 first:pt-0 last:pb-0 lg:grid-cols-[minmax(10rem,16rem)_1fr] lg:items-center lg:gap-4 lg:py-2.5">
      <h3 className="font-medium text-muted-foreground text-sm lg:text-foreground">
        {group.sectorName} · {group.roleName}
      </h3>
      <div className="text-sm">
        <RosterSeats people={group.people} openCount={group.openCount} />
      </div>
    </li>
  );
}

function Roster({ detail, past }: RosterProps) {
  const { roster, ministryId, cycleId } = detail;
  return (
    <section aria-labelledby="assignment-roster">
      <Card className="surface-panel">
        <CardHeader className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 id="assignment-roster" className="workspace-section-title">
            {past
              ? m.assignment_roster_heading_past()
              : m.assignment_roster_heading()}
          </h2>
          {/* The same link in every state, so it is never mistaken for an action. */}
          <Link
            to="/app/my-schedule/$ministryId/$cycleId"
            params={{ ministryId, cycleId }}
            // The full schedule's way back returns to this shift.
            search={{ from: detail.assignmentId }}
            className={cn(
              'radius-control -mx-2 inline-flex items-center px-2 font-medium text-primary text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring',
              TOUCH_TO_DESKTOP,
            )}
          >
            {m.assignment_full_schedule()}
          </Link>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-border/70">
            {roster.map((group) => (
              <RosterRow
                key={`${group.sectorName}:${group.roleName}`}
                group={group}
              />
            ))}
          </ul>
        </CardContent>
      </Card>
    </section>
  );
}

function AssignmentView({
  detail,
  isOnline,
  isCached,
  isRefreshing,
  isRefreshError,
  onRefresh,
}: AssignmentViewProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const [swapOpen, setSwapOpen] = useState(false);
  const timing = shiftTiming(detail);
  const isLocked = useSchedulingLocked();
  // A Swap request is for upcoming Assignments without one already open; none under the Lock.
  const canSwap =
    !isLocked &&
    timing === 'upcoming' &&
    !detail.leftSchedule &&
    detail.swapRequest?.status !== 'open';
  const past = timing === 'past';
  return (
    <WorkspacePage className={cn(canSwap && 'max-md:pb-20')}>
      <MyScheduleBackLink />
      <MyScheduleOfflineBanner
        isOffline={!isOnline}
        isUsingCachedData={isCached}
        lastUpdatedAt={detail.fetchedAt}
        onRefresh={onRefresh}
        refreshState={
          isRefreshing ? 'refreshing' : isRefreshError ? 'error' : 'idle'
        }
      />
      <WorkspaceIntroPanel
        title={detail.eventTitle}
        titleViewTransitionName={SHIFT_TITLE_TRANSITION}
        panelViewTransitionName={SHIFT_PANEL_TRANSITION}
        description={introLine({ detail, past })}
        autoFocusTitle
        aside={
          <div className="flex w-full flex-wrap items-center gap-2 xl:w-auto xl:justify-end">
            <HeaderStatChip
              testId="assignment-when-chip"
              label={m.assignment_field_when()}
              labelClassName="max-md:sr-only"
              value={
                <WhenValue
                  when={shiftWhen({ detail, timeZone })}
                  arrival={arrivalLabel({ ...detail, timeZone })}
                  timing={timing}
                  countdown={startsIn({
                    startTime: detail.startTime,
                    timeZone,
                  })}
                />
              }
            />
            {detail.leaderName ? (
              <HeaderStatChip
                testId="assignment-leader-chip"
                label={m.assignment_field_leader()}
                value={detail.leaderName}
              />
            ) : null}
          </div>
        }
      />
      <ReplacingStatus detail={detail} />
      <SwapStatus detail={detail} timeZone={timeZone} />
      {canSwap ? (
        // Offline the request cannot be sent; the banner says why.
        <SwapAction
          disabled={!isOnline}
          onAsk={() => setSwapOpen(true)}
          askAgain={detail.swapRequest?.status === 'kept'}
        />
      ) : null}
      <Roster detail={detail} past={past} />
      <SwapRequestSheet
        assignmentId={detail.assignmentId}
        open={swapOpen}
        onOpenChange={setSwapOpen}
        context={m.swap_sheet_context({
          event: detail.eventTitle,
          when: shiftWhen({ detail, timeZone }),
        })}
        leaderName={detail.leaderName}
      />
    </WorkspacePage>
  );
}

function LoadingIntro() {
  return (
    <Pending
      label={m.assignment_detail_loading()}
      className="surface-panel workspace-panel-lg space-y-3"
    >
      <Skeleton className="radius-control h-9 w-2/3" />
      <Skeleton className="radius-control h-5 w-1/2" />
      <Skeleton className="radius-control h-7 w-64" />
    </Pending>
  );
}

export function AssignmentDetailPage({
  assignmentId,
}: AssignmentDetailPageProps) {
  const isOnline = useOnlineState();
  const { churchId = null, userId = null } = useCallerCapabilitiesScope() ?? {};
  const scope = churchId && userId ? { userId, churchId } : null;
  const query = useQuery({
    queryKey: ['assignment-detail', assignmentId],
    queryFn: () => fetchAssignmentDetail({ assignmentId, scope }),
    ...cachedReadOptions({
      scope,
      key: assignmentDetailCacheKey(assignmentId),
      isOnline,
      schema: cachedAssignmentDetailSchema,
    }),
    meta: { showsOwnError: true },
  });
  if (query.isLoading)
    return (
      <WorkspacePage>
        <MyScheduleBackLink />
        <LoadingIntro />
      </WorkspacePage>
    );
  // Retained data stays on screen when a refetch fails; the full error is for no data.
  if (query.isError && !query.data) {
    const status = isAxiosError(query.error)
      ? query.error.response?.status
      : undefined;
    // 404 is also another Volunteer's id (ADR-0009), so one neutral message.
    if (status === 404)
      return (
        <WorkspacePage>
          <MyScheduleBackLink />
          <Alert role="status">
            <AlertTitle>{m.assignment_stale_heading()}</AlertTitle>
            <AlertDescription className="space-y-3">
              <p>{m.assignment_stale()}</p>
              <Link
                to="/app/my-schedule"
                className={buttonVariants({
                  variant: 'outline',
                  className: TOUCH_TO_DESKTOP,
                })}
              >
                {m.assignment_stale_back()}
              </Link>
            </AlertDescription>
          </Alert>
        </WorkspacePage>
      );
    return (
      <WorkspacePage>
        <MyScheduleBackLink />
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            <span>{m.assignment_detail_load_error()}</span>
            <Button
              variant="outline"
              className={TOUCH_TO_DESKTOP}
              onClick={() => query.refetch()}
            >
              {m.schedules_retry()}
            </Button>
          </AlertDescription>
        </Alert>
      </WorkspacePage>
    );
  }
  if (!query.data) return null;
  return (
    <AssignmentView
      detail={query.data}
      isOnline={isOnline}
      isCached={query.isPlaceholderData || !isOnline}
      isRefreshing={query.isFetching}
      isRefreshError={query.isRefetchError}
      onRefresh={() => void query.refetch()}
    />
  );
}
