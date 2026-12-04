import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChartColumn, Gauge } from 'lucide-react';
import { useId } from 'react';
import type {
  Availability,
  CoverageRingProps,
  FormatPercentInput,
  InsightsErrorInput,
  InsightsProps,
  MeterProps,
  MeterToneInput,
  Staffing,
  TrendBarProps,
} from './home-insights.types';
import { AnimatedNumber } from '@/features/home/components/animated-number';
import { HomeWidget } from '@/features/home/components/home-widget';
import { homeSectionQueryKey } from '@/features/home/lib/home-query-keys';
import { cn } from '@/lib/utils';
import {
  nameMorphSource,
  SCHEDULE_TITLE_TRANSITION,
} from '@/shared/utils/view-transition-names';
import { adminApi } from '@/utils/api-instances';

export function useScheduleInsights({
  churchId,
  userId,
  scope,
  enabled = true,
}: InsightsProps) {
  return useQuery({
    queryKey: homeSectionQueryKey({
      section: 'leadership',
      churchId,
      userId,
      parts: ['insights', scope],
    }),
    queryFn: () => adminApi.getScheduleInsights(),
    enabled,
  });
}

/** Whole percent, floored so a schedule one spot short never reads 100%. */
export function coveragePercent({ filled, needed }: Staffing): number {
  return needed > 0 ? Math.floor((filled * 100) / needed) : 0;
}

function responsePercent({ answered, asked }: Availability): number {
  return asked > 0 ? Math.floor((answered * 100) / asked) : 0;
}

export function formatPercent({ percent }: FormatPercentInput): string {
  return new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(percent / 100);
}

const percentText = (percent: number) => formatPercent({ percent });

function insightsError({ query }: InsightsErrorInput) {
  return query.isError
    ? { message: m.home_insights_error(), retry: () => query.refetch() }
    : undefined;
}

/**
 * The Staffing Meter's traffic light (DESIGN.md), softened for the dashboard:
 * the same `--meter-*` hues at reduced opacity, so status reads without shouting.
 */
function meterTone({ percent }: MeterToneInput) {
  if (percent >= 100) return 'bg-meter-success/60';
  if (percent >= 50) return 'bg-meter-warning/70';
  return 'bg-meter-danger/60';
}

/** A thin bar that grows from its old width to the new one when the value changes after first paint. */
export function Meter({ percent, fill, thin }: MeterProps) {
  return (
    <span
      aria-hidden
      className={cn(
        'radius-control block overflow-hidden bg-muted',
        thin ? 'h-1' : 'h-1.5',
      )}
    >
      <span
        className={cn(
          'radius-control block h-full transition-[width] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none',
          fill,
        )}
        style={{ width: `${Math.min(percent, 100)}%` }}
      />
    </span>
  );
}

/** The focus Cycle's coverage as a ring in the chart gradient, its percent in the middle. */
function CoverageRing({ percent }: CoverageRingProps) {
  const ringId = useId();
  const length = 2 * Math.PI * 40;
  return (
    <span className="relative grid size-24 shrink-0 place-items-center">
      <svg
        aria-hidden
        viewBox="0 0 100 100"
        className="absolute inset-0 -rotate-90"
      >
        <defs>
          <linearGradient id={ringId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--dash-ring-from)" />
            <stop offset="100%" stopColor="var(--dash-ring-to)" />
          </linearGradient>
        </defs>
        <circle
          cx="50"
          cy="50"
          r="40"
          strokeWidth="10"
          className="fill-none stroke-muted"
        />
        <circle
          cx="50"
          cy="50"
          r="40"
          strokeWidth="10"
          strokeLinecap="round"
          stroke={`url(#${ringId})`}
          strokeDasharray={length}
          strokeDashoffset={length * (1 - Math.min(percent, 100) / 100)}
          className="fill-none transition-[stroke-dashoffset] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
        />
      </svg>
      <AnimatedNumber
        value={percent}
        format={percentText}
        className="font-semibold text-2xl tracking-tight"
      />
    </span>
  );
}

/** Coverage of the focus Cycle: one inline figure, its availability answers, then each Ministry least covered first. */
export function CoverageWidget(props: InsightsProps) {
  const query = useScheduleInsights(props);
  const focus = query.data?.focus;
  const totals = query.data?.cycles.find(
    (cycle) => cycle.cycleId === focus?.cycleId,
  );
  const percent = totals ? coveragePercent(totals) : 0;
  return (
    <HomeWidget
      title={
        focus
          ? m.home_coverage_title({ cycleName: focus.name })
          : m.home_trend_coverage()
      }
      icon={<Gauge aria-hidden className="size-4" />}
      tone="time"
      loading={query.isPending}
      error={insightsError({ query })}
    >
      {!focus || !totals ? (
        <p className="text-muted-foreground">{m.home_coverage_none()}</p>
      ) : (
        <div className="space-y-5">
          <div className="grid @xl:grid-cols-2 @xl:gap-8 gap-4">
            <div className="flex items-center gap-4">
              <CoverageRing percent={percent} />
              <p className="grid gap-0.5 text-sm tabular-nums">
                <span>{m.home_coverage_filled(totals)}</span>
                {totals.needed > totals.filled ? (
                  <span className="text-muted-foreground">
                    {m.home_coverage_open({
                      count: totals.needed - totals.filled,
                    })}
                  </span>
                ) : null}
              </p>
            </div>
            {totals.asked > 0 ? (
              <div className="space-y-2 @xl:self-end">
                <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                  <span>{m.home_trend_answered()}</span>
                  <span className="text-muted-foreground tabular-nums">
                    <AnimatedNumber
                      value={responsePercent(totals)}
                      format={percentText}
                      className="font-semibold text-foreground"
                    />{' '}
                    · {totals.answered}/{totals.asked}
                  </span>
                </p>
                <Meter
                  percent={responsePercent(totals)}
                  fill="bg-primary/50"
                  thin
                />
              </div>
            ) : null}
          </div>
          {focus.ministries.length === 0 ? (
            <p className="text-muted-foreground">{m.home_coverage_empty()}</p>
          ) : (
            <ul className="grid @2xl:grid-cols-2 gap-x-8 border-t pt-3">
              {focus.ministries.map((ministry) => {
                const ministryPercent = coveragePercent(ministry);
                const open = ministry.needed - ministry.filled;
                return (
                  <li key={ministry.ministryId}>
                    <Link
                      to="/app/schedules/$ministryId/$cycleId"
                      params={{
                        ministryId: ministry.ministryId,
                        cycleId: focus.cycleId,
                      }}
                      viewTransition
                      onClick={(event) =>
                        nameMorphSource({
                          event,
                          name: SCHEDULE_TITLE_TRANSITION,
                        })
                      }
                      aria-label={m.home_coverage_ministry({
                        ministryName: ministry.name,
                        filled: ministry.filled,
                        needed: ministry.needed,
                      })}
                      className="radius-control -mx-2 flex min-h-11 flex-col justify-center gap-1.5 px-2 py-2 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span className="flex items-baseline justify-between gap-3 text-sm">
                        <span data-morph-title className="truncate">
                          {ministry.name}
                        </span>
                        <span className="flex shrink-0 items-baseline gap-2 text-muted-foreground text-sm tabular-nums">
                          {open > 0 ? (
                            <span>{m.home_coverage_open({ count: open })}</span>
                          ) : null}
                          <span>
                            {ministry.filled}/{ministry.needed}
                          </span>
                          <AnimatedNumber
                            value={ministryPercent}
                            format={percentText}
                            className="min-w-9 text-right font-semibold text-foreground"
                          />
                        </span>
                      </span>
                      <Meter
                        percent={ministryPercent}
                        fill={meterTone({ percent: ministryPercent })}
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </HomeWidget>
  );
}

/** Column height in pixels for 100%. */
const TREND_PLOT = 150;

/** One cycle's column: spots filled (the chart gradient) beside answers given (the cyan line colour), each with its percent on top. */
function TrendBar({ percent, className }: TrendBarProps) {
  return (
    <span className="flex w-full max-w-10 flex-col items-center justify-end gap-1">
      <span className="text-xs tabular-nums">
        {percent === null ? '–' : percentText(percent)}
      </span>
      <span
        className={cn('block-rise radius-check w-full', className)}
        style={{
          height: `${Math.max(2, ((percent ?? 0) * TREND_PLOT) / 100)}px`,
        }}
      />
    </span>
  );
}

/**
 * The latest Cycles side by side, oldest first: for each, the share of spots
 * filled and of availability answered, as paired columns with exact numbers.
 * The same facts are listed for screen readers.
 */
export function TrendWidget(props: InsightsProps) {
  const query = useScheduleInsights(props);
  const cycles = query.data?.cycles ?? [];
  return (
    <HomeWidget
      title={m.home_trend_title()}
      icon={<ChartColumn aria-hidden className="size-4" />}
      tone="serve"
      loading={query.isPending}
      error={insightsError({ query })}
    >
      {cycles.length === 0 ? (
        <p className="text-muted-foreground">{m.home_coverage_none()}</p>
      ) : (
        <figure className="grid gap-3">
          <ol aria-hidden className="grid auto-cols-fr grid-flow-col gap-3">
            {cycles.map((cycle) => (
              <li key={cycle.cycleId} className="grid gap-2">
                <span
                  className="dot-grid flex items-end justify-center gap-1.5 border-b"
                  style={{ height: `${TREND_PLOT + 24}px` }}
                >
                  <TrendBar
                    percent={cycle.needed > 0 ? coveragePercent(cycle) : null}
                    className="dash-served"
                  />
                  <TrendBar
                    percent={cycle.asked > 0 ? responsePercent(cycle) : null}
                    className="dash-answered"
                  />
                </span>
                <span className="text-balance text-center text-sm leading-tight">
                  {cycle.name}
                </span>
              </li>
            ))}
          </ol>
          <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground text-sm">
            <span className="flex items-center gap-1.5">
              <span className="radius-check dash-served size-3" />
              {m.home_trend_coverage()}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="radius-check dash-answered size-3" />
              {m.home_trend_answered()}
            </span>
          </figcaption>
          <dl className="sr-only">
            {cycles.map((cycle) => (
              <div key={cycle.cycleId}>
                <dt>{cycle.name}</dt>
                <dd>
                  {m.home_trend_coverage()}:{' '}
                  {cycle.needed > 0
                    ? `${percentText(coveragePercent(cycle))} (${cycle.filled}/${cycle.needed})`
                    : m.home_trend_no_spots()}
                </dd>
                <dd>
                  {m.home_trend_answered()}:{' '}
                  {cycle.asked > 0
                    ? `${percentText(responsePercent(cycle))} (${cycle.answered}/${cycle.asked})`
                    : m.home_trend_no_asks()}
                </dd>
              </div>
            ))}
          </dl>
        </figure>
      )}
    </HomeWidget>
  );
}
