import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  formatDayMonthShort,
  formatMonthShort,
  formatMonthYear,
  formatWeekdayShort,
  now,
  parseCalendarDay,
  today,
} from '@church/time';
import { Link } from '@tanstack/react-router';
import { ChartColumn } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { HomeWidget } from '@/features/home/components/home-widget';
import type {
  MonthDay,
  MonthDaysInput,
  ServingMonth,
  ServingStatsProps,
} from '@/features/home/components/my-serving-section.types';
import { cn } from '@/lib/utils';
import { dayOf, formatTimeOf } from '@/shared/utils/church-time';
import { pluralMessage } from '@/shared/utils/plural';

/** Months ahead the chart may reach for shifts already scheduled. */
const MONTHS_AHEAD = 3;
/** Pixels one shift takes in a column until a busy month needs them smaller. */
const UNIT = 16;
/** Column drawing height in pixels. */
const PLOT = 120;

function followingMonth(key: string): string {
  const [year, month] = key.split('-').map(Number);
  return month === 12
    ? `${year + 1}-01`
    : `${year}-${String(month + 1).padStart(2, '0')}`;
}

/** The history's months, then the months ahead that already hold a scheduled shift. */
function servingMonths({
  servingHistory,
  scheduledByMonth,
}: ServingStatsProps['data']): ServingMonth[] {
  const ahead = new Map(
    scheduledByMonth.map(({ month, shifts }) => [month.slice(0, 7), shifts]),
  );
  const month = (key: string): ServingMonth => ({
    key,
    servedShifts: [],
    scheduled: ahead.get(key) ?? [],
  });
  const months = servingHistory.map(({ month: first, shifts }) => ({
    ...month(first.slice(0, 7)),
    servedShifts: shifts,
  }));
  const lastAhead = scheduledByMonth.at(-1)?.month.slice(0, 7);
  let key = months.at(-1)?.key;
  for (
    let i = 0;
    key && lastAhead && key < lastAhead && i < MONTHS_AHEAD;
    i++
  ) {
    key = followingMonth(key);
    months.push(month(key));
  }
  return months;
}

const servedText = (count: number) =>
  pluralMessage({
    count,
    one: () => m.home_serving_detail_served_one(),
    other: () => m.home_serving_detail_served_other({ count }),
  });

const scheduledText = (count: number) =>
  pluralMessage({
    count,
    one: () => m.home_serving_detail_scheduled_one(),
    other: () => m.home_serving_detail_scheduled_other({ count }),
  });

/** A month's shifts grouped by day, in order: the served days, then the days ahead. */
function monthDays({ month, timeZone }: MonthDaysInput): MonthDay[] {
  const days: MonthDay[] = [];
  const add = ({ kind, shifts }: Pick<MonthDay, 'kind' | 'shifts'>) => {
    for (const shift of shifts) {
      const day = dayOf({ value: shift.startTime, timeZone });
      const last = days.at(-1);
      if (last?.kind === kind && last.day === day) last.shifts.push(shift);
      else days.push({ kind, day, shifts: [shift] });
    }
  };
  add({ kind: 'served', shifts: month.servedShifts });
  add({ kind: 'scheduled', shifts: month.scheduled });
  return days;
}

/** Popover rows per page of days: about what a card holds before it scrolls. */
const DAYS_PER_PAGE = 3;

/**
 * A month's shifts day by day, earliest first: served days filled, days ahead
 * hatched, as in the column. A busy month shows its first days and offers
 * more; the list then scrolls, its bar showing only while it moves.
 */
function MonthDetailDays({ month, timeZone }: MonthDaysInput) {
  const locale = getLocale();
  const days = monthDays({ month, timeZone });
  const [shown, setShown] = useState(DAYS_PER_PAGE);
  return (
    <div className="grid gap-2">
      <ScrollArea
        className="-mx-1"
        // Capped only once more days are in: the first page shows whole.
        viewportClassName={cn('px-1', shown > DAYS_PER_PAGE && 'max-h-80')}
        scrollbarClassName="opacity-0 transition-opacity data-hovering:opacity-100 data-scrolling:opacity-100 [&>[data-slot=scroll-area-thumb]]:rounded-full"
      >
        <div className="grid gap-3">
          {days.slice(0, shown).map((group) => (
            <section
              key={`${group.kind}-${group.day}`}
              className="grid gap-0.5"
            >
              <h4 className="flex items-center gap-2 font-medium text-muted-foreground text-sm">
                <span
                  aria-hidden
                  className={cn(
                    'radius-check size-2.5 shrink-0',
                    group.kind === 'served' ? 'dash-served' : 'dash-scheduled',
                  )}
                />
                <span className="first-letter:uppercase">
                  {formatWeekdayShort({
                    day: group.day,
                    locale,
                  }).replace('.', '')}{' '}
                  {formatDayMonthShort({
                    day: group.day,
                    locale,
                  })}
                </span>
                <span className="sr-only">
                  {group.kind === 'served'
                    ? m.home_serving_legend_served()
                    : m.home_serving_legend_scheduled()}
                </span>
              </h4>
              <ul className="grid">
                {group.shifts.map((shift) => (
                  <li key={shift.assignmentId}>
                    <Link
                      to="/app/my-schedule/$assignmentId"
                      params={{
                        assignmentId: shift.assignmentId,
                      }}
                      className="radius-control -mx-1 flex min-h-11 flex-wrap items-center gap-x-2 px-1 py-1 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span className="font-semibold tabular-nums">
                        {formatTimeOf({
                          value: shift.startTime,
                          timeZone,
                        })}
                        –
                        {formatTimeOf({
                          value: shift.endTime,
                          timeZone,
                        })}
                      </span>
                      <span className="min-w-0 truncate">
                        {shift.eventTitle}
                      </span>
                      <span className="text-muted-foreground text-sm">
                        {shift.roleName}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </ScrollArea>
      {days.length > shown ? (
        <Button
          variant="ghost"
          size="sm"
          className="justify-self-start"
          onClick={() => setShown((count) => count + DAYS_PER_PAGE)}
        >
          {m.home_serving_detail_more()}
        </Button>
      ) : null}
    </div>
  );
}

const dayOfMonth = (key: string) => parseCalendarDay({ value: `${key}-01` });

/**
 * The volunteer's own serving, as facts: how many shifts in the last six
 * months, the monthly average, what is already scheduled, and a column per
 * month (served filled, scheduled hatched, the exact count on top, the average
 * as a dashed line). A month opens its detail on hover or tap.
 */
export function ServingStatsWidget({ data, timeZone }: ServingStatsProps) {
  const locale = getLocale();
  const months = servingMonths(data);
  const total = data.servingHistory.reduce(
    (sum, { shifts }) => sum + shifts.length,
    0,
  );
  const average = total / Math.max(1, data.servingHistory.length);
  // Every shift ahead, beyond the months the chart reaches.
  const scheduled = data.scheduledByMonth.reduce(
    (sum, { shifts }) => sum + shifts.length,
    0,
  );
  const tallest = Math.max(
    1,
    average,
    ...months.map(
      ({ servedShifts, scheduled: s }) => servedShifts.length + s.length,
    ),
  );
  // Each shift keeps its block size until a busy month needs them smaller.
  const unit = Math.min(UNIT, PLOT / tallest);
  const currentKey = today({ instant: now(), timeZone }).slice(0, 7);
  const averageText = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
  }).format(average);
  const stats = [
    { value: String(total), label: m.home_stats_total() },
    { value: averageText, label: m.home_stats_average() },
    { value: String(scheduled), label: m.home_stats_scheduled() },
  ];
  return (
    <HomeWidget
      title={m.home_serving_title()}
      className="dash-stats"
      icon={<ChartColumn aria-hidden className="size-4" />}
      tone="serve"
    >
      <div className="grid gap-5">
        <dl className="grid grid-cols-3 divide-x">
          {stats.map(({ value, label }) => (
            <div key={label} className="grid gap-0.5 px-3 first:pl-0">
              {/* The label is read first; the number still shows on top. */}
              <dt className="order-2 text-muted-foreground text-sm leading-snug">
                {label}
              </dt>
              <dd className="order-1 font-semibold text-3xl tabular-nums tracking-tight">
                {value}
              </dd>
            </div>
          ))}
        </dl>
        {/* Nothing served or scheduled yet: one line, not an empty chart. */}
        {total === 0 && scheduled === 0 ? (
          <p className="text-muted-foreground">{m.home_serving_empty()}</p>
        ) : (
          <figure className="grid gap-3">
            <div className="relative">
              {average > 0 ? (
                <span
                  aria-hidden
                  className="dash-average pointer-events-none absolute inset-x-0 z-10 border-t-2 border-dashed"
                  style={{ bottom: `${28 + average * unit}px` }}
                />
              ) : null}
              <ol className="grid auto-cols-fr grid-flow-col gap-1">
                {months.map((month, column) => {
                  const label = formatMonthShort({
                    day: dayOfMonth(month.key),
                    locale,
                  });
                  const face = (
                    <span className="flex w-full flex-col items-center gap-2">
                      <span
                        className={cn(
                          'dot-grid flex w-full flex-col-reverse items-center border-b',
                          month.key > currentKey && 'border-dashed',
                        )}
                        style={{ height: `${PLOT + 4}px` }}
                      >
                        {/* One segment per day, its shifts split by hairlines; a gap marks the next day. */}
                        {monthDays({ month, timeZone }).map((group, g) => (
                          <span
                            key={`${group.kind}-${group.day}`}
                            className={cn(
                              'block-rise radius-check flex w-full max-w-9 shrink-0 flex-col divide-y divide-card/70',
                              group.kind === 'served'
                                ? 'dash-served'
                                : 'dash-scheduled',
                            )}
                            style={
                              {
                                marginTop: `${Math.max(4, unit * 0.4)}px`,
                                '--rise-delay': `${column * 40 + g * 30}ms`,
                              } as CSSProperties
                            }
                          >
                            {group.shifts.map((shift) => (
                              <span
                                key={shift.assignmentId}
                                className="shrink-0"
                                style={{ height: `${unit * 0.6}px` }}
                              />
                            ))}
                          </span>
                        ))}
                        <span className="mb-1 shrink-0 text-xs tabular-nums leading-4">
                          {month.servedShifts.length > 0 ? (
                            <span className="font-semibold">
                              {month.servedShifts.length}
                            </span>
                          ) : null}
                          {month.servedShifts.length > 0 &&
                          month.scheduled.length > 0 ? (
                            <span className="text-muted-foreground"> + </span>
                          ) : null}
                          {month.scheduled.length > 0 ? (
                            <span className="font-semibold text-primary">
                              {month.scheduled.length}
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <span
                        className={cn(
                          'text-xs',
                          month.key === currentKey
                            ? 'font-semibold text-foreground'
                            : 'text-muted-foreground',
                        )}
                      >
                        {label}
                      </span>
                    </span>
                  );
                  const full = formatMonthYear({
                    day: dayOfMonth(month.key),
                    locale,
                  });
                  return (
                    <li key={month.key} className="flex">
                      {month.servedShifts.length + month.scheduled.length >
                      0 ? (
                        <Popover>
                          <PopoverTrigger
                            openOnHover
                            delay={120}
                            aria-label={m.home_serving_month_label({
                              month: full,
                              served: servedText(month.servedShifts.length),
                              upcoming: scheduledText(month.scheduled.length),
                            })}
                            className="radius-control flex w-full cursor-pointer pb-1 transition-colors hover:bg-accent/60 focus-visible:outline-2 focus-visible:outline-ring data-popup-open:bg-accent"
                          >
                            {face}
                          </PopoverTrigger>
                          <PopoverContent
                            side="top"
                            // Portalled out of the dashboard: it brings the chart's colours along.
                            className="home-dash w-96 gap-3 p-4"
                          >
                            <p className="font-semibold text-base">{full}</p>
                            <p className="flex flex-wrap gap-2">
                              {month.servedShifts.length > 0 ? (
                                <Badge>
                                  {servedText(month.servedShifts.length)}
                                </Badge>
                              ) : null}
                              {month.scheduled.length > 0 ? (
                                <Badge variant="secondary">
                                  {scheduledText(month.scheduled.length)}
                                </Badge>
                              ) : null}
                            </p>
                            <MonthDetailDays
                              month={month}
                              timeZone={timeZone}
                            />
                          </PopoverContent>
                        </Popover>
                      ) : (
                        <span aria-hidden className="flex w-full pb-1">
                          {face}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
            <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground text-sm">
              <span className="flex items-center gap-1.5">
                <span className="radius-check dash-served size-3" />
                {m.home_serving_legend_served()}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="dash-scheduled radius-check size-3" />
                {m.home_serving_legend_scheduled()}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="dash-average w-4 border-t-2 border-dashed" />
                {m.home_serving_legend_average()}
              </span>
            </figcaption>
          </figure>
        )}
        {data.ministryOptions.length ? (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">
              {m.home_serving_where()}
            </span>
            {data.ministryOptions.map((ministry) => (
              <Badge key={ministry.id} variant="secondary">
                {ministry.name}
              </Badge>
            ))}
          </p>
        ) : null}
      </div>
    </HomeWidget>
  );
}
