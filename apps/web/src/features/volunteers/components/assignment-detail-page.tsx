import { m } from '@church/i18n/messages';
import { compareInstants, now, parseInstant, today } from '@church/time';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import { ArrowLeftRight, CheckCircle2 } from 'lucide-react';
import { Fragment, useState } from 'react';
import { useOnlineState } from '../hooks/use-online-state';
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
  RosterProps,
  RosterRowProps,
  ShiftTiming,
  SwapActionProps,
  SwapStatusProps,
  WhenInput,
  WhenValueProps,
} from './assignment-detail-page.types';
import { MyScheduleBackLink } from './my-schedule-back-link';
import { MyScheduleOfflineBanner } from './my-schedule-offline-banner';
import {
  VariantCHeaderChip,
  VOLUNTEER_STATES,
  VOLUNTEER_VARIANTS,
  type VolunteerProtoState,
  VolunteerSwapPrototype,
} from './swap-request.prototype';
import { SwapRequestSheet } from './swap-request-sheet';
import { SwapWithdrawButton } from './swap-withdraw-button';
import { HeaderStatChip } from '@/components/header-stat-chip';
import {
  PrototypeSwitcher,
  usePrototypeParams,
} from '@/components/prototype-switcher';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import { cn } from '@/lib/utils';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { dayOf, formatTimeOf } from '@/shared/utils/church-time';

/** Volunteer controls: 44px to the thumb, the 32px desktop density from md. */
const TOUCH_TO_DESKTOP = 'min-h-11 md:min-h-0';

const swapStatusLine = {
  open: () => m.swap_requested_waiting(),
  withdrawn: () => '',
  covered: () => m.swap_covered(),
  kept: () => m.swap_kept(),
  expired: () => m.swap_expired(),
};

/** Open needs attention (amber), covered is settled (green); the rest are neutral. */
const swapTone = {
  open: 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-100',
  withdrawn: '',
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
  if (ministry === sector)
    return past
      ? m.assignment_intro_past({ role, sector })
      : m.assignment_intro_upcoming({ role, sector });
  return past
    ? m.assignment_intro_past_ministry({ role, sector, ministry })
    : m.assignment_intro_upcoming_ministry({ role, sector, ministry });
}

function openSpots(count: number): string {
  return count === 1
    ? m.assignment_roster_open_one()
    : m.assignment_roster_open_other({ count });
}

/** The time, then how soon (primary) or that it is over (muted). */
function WhenValue({ when, timing, countdown }: WhenValueProps) {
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
      {state ? (
        <>
          <span aria-hidden="true"> · </span>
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
function SwapAction({ disabled, onAsk }: SwapActionProps) {
  return (
    <section
      aria-labelledby="swap-ask-prompt"
      className="surface-subtle flex items-center justify-between gap-4 px-4 py-3 max-md:contents"
    >
      <p
        id="swap-ask-prompt"
        className="text-muted-foreground text-sm max-md:sr-only"
      >
        {m.swap_ask_prompt()}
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

function SwapStatus({ detail }: SwapStatusProps) {
  const { swapRequest } = detail;
  if (!swapRequest || swapRequest.status === 'withdrawn') return null;
  const Icon = swapRequest.status === 'covered' ? CheckCircle2 : ArrowLeftRight;
  return (
    <section
      aria-labelledby="swap-requested"
      className={cn(
        'radius-surface flex gap-3 border p-3',
        swapTone[swapRequest.status],
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 flex-1 space-y-1">
        <p id="swap-requested" className="font-semibold">
          {swapStatusLine[swapRequest.status]()}
        </p>
        {swapRequest.status === 'open' ? (
          <p className="text-sm">{m.swap_still_scheduled()}</p>
        ) : null}
        {swapRequest.status === 'open' && swapRequest.note ? (
          <p className="text-sm opacity-90">
            {m.swap_requested_note({ note: swapRequest.note })}
          </p>
        ) : null}
        {swapRequest.status === 'kept' && swapRequest.reply ? (
          <p className="text-muted-foreground text-sm">
            {m.swap_kept_reply({ reply: swapRequest.reply })}
          </p>
        ) : null}
        {swapRequest.status === 'open' ? (
          <div className="pt-2">
            <SwapWithdrawButton assignmentId={detail.assignmentId} />
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** Names on one line, comma-separated, and the open spots as one muted count. */
function RosterRow({ group }: RosterRowProps) {
  return (
    <li className="grid gap-1 py-3 first:pt-0 last:pb-0 md:grid-cols-[minmax(10rem,16rem)_1fr] md:gap-4 md:py-2.5">
      <h3 className="font-medium text-muted-foreground text-sm md:text-foreground">
        {group.sectorName} · {group.roleName}
      </h3>
      <p className="text-sm">
        {group.people.length > 0 ? (
          <span className="inline">
            {group.people.map((person, index) => (
              // Names can repeat within a group; order is stable per read.
              <Fragment key={index}>
                {/* A name never breaks; the line wraps between names. */}
                <span
                  className={cn(
                    'whitespace-nowrap',
                    person.isYou && 'font-semibold',
                  )}
                  aria-current={person.isYou ? 'true' : undefined}
                >
                  {person.name}
                  {person.isYou ? (
                    <Badge className="ml-1.5 align-middle">
                      {m.assignment_roster_you()}
                    </Badge>
                  ) : null}
                </span>
                {index < group.people.length - 1 ? ', ' : null}
              </Fragment>
            ))}
          </span>
        ) : null}
        {group.openCount > 0 ? (
          <span className="text-muted-foreground">
            {group.people.length > 0 ? (
              <span aria-hidden="true"> · </span>
            ) : null}
            {openSpots(group.openCount)}
          </span>
        ) : null}
      </p>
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
  // PROTOTYPE #1378
  const proto = usePrototypeParams(VOLUNTEER_VARIANTS, VOLUNTEER_STATES);
  const protoOn = proto.variant !== '0';
  const protoState = proto.state as VolunteerProtoState;
  const timing = shiftTiming(detail);
  // A Swap request is for upcoming Assignments without one already open.
  const canSwap =
    timing === 'upcoming' && detail.swapRequest?.status !== 'open';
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
            {proto.variant === 'C' ? (
              <VariantCHeaderChip state={protoState} />
            ) : null}
          </div>
        }
      />
      {protoOn ? (
        <VolunteerSwapPrototype
          variant={proto.variant}
          detail={detail}
          state={protoState}
          setState={(state) => proto.set({ state })}
          isOnline={isOnline}
        />
      ) : (
        <>
          <SwapStatus detail={detail} />
          {canSwap ? (
            // Offline the request cannot be sent; the banner says why.
            <SwapAction disabled={!isOnline} onAsk={() => setSwapOpen(true)} />
          ) : null}
        </>
      )}
      <Roster detail={detail} past={past} />
      <SwapRequestSheet
        assignmentId={detail.assignmentId}
        open={swapOpen}
        onOpenChange={setSwapOpen}
      />
      <PrototypeSwitcher
        variants={VOLUNTEER_VARIANTS}
        states={VOLUNTEER_STATES}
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
