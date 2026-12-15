import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  calendarDaysBetween,
  formatLongCalendarDay,
  formatMonthShort,
  formatWeekdayShort,
  now,
  parseCalendarDay,
  today,
} from '@lunalabs/time';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CalendarClock } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import type { PriorityCheckCardProps } from '@/features/scheduling/utils/home-priority.types';
import { cn } from '@/lib/utils';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { pluralMessage } from '@/shared/utils/plural';
import { volunteerApi } from '@/utils/api-instances';

/** Day tiles shown before the rest fold into "+N". */
const SHOWN_DAYS = 8;

/**
 * Priority for an availability request: what is asked (the days and how many
 * shifts, read through the same query as the answer page, so "Responder"
 * opens already filled) and how long is left to answer, in the dashboard's
 * spotlight style. Overdue turns the light warmer and says it can still be answered.
 */
export function PriorityCheckCard({ check, overdue }: PriorityCheckCardProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const locale = getLocale();
  const detail = useQuery({
    queryKey: ['availability-check', check.id],
    queryFn: () => volunteerApi.getAvailabilityCheck(check.id),
  });
  const churchDay = today({ instant: now(), timeZone });
  const answerBy = check.answerBy
    ? parseCalendarDay({ value: check.answerBy.slice(0, 10) })
    : null;
  const daysLeft = answerBy
    ? calendarDaysBetween({ start: churchDay, end: answerBy })
    : null;
  const openDays = (detail.data?.days ?? []).filter(
    ({ state }) => state === 'open',
  );
  const counts = detail.data?.counts;
  const sentence = (
    overdue ? m.home_priority_check_overdue : m.home_priority_check_pending
  )({ ministryName: check.ministryName, cycleName: check.cycleName });
  return (
    <section
      aria-labelledby="home-priority"
      data-overdue={overdue || undefined}
      className="@container priority-dash surface-panel p-4 md:p-5"
    >
      <div className="grid @3xl:grid-cols-[minmax(0,1fr)_auto] @3xl:items-center gap-5">
        <div className="grid min-w-0 gap-3">
          <h3
            id="home-priority"
            className="flex items-center gap-2.5 font-semibold text-base"
          >
            <span className="dash-chip" data-tone="answer">
              <CalendarClock aria-hidden className="size-4" />
            </span>
            {m.home_priority()}
          </h3>
          <p className="text-balance font-semibold text-xl leading-snug md:text-2xl">
            {sentence}
          </p>
          {counts ? (
            <p className="text-muted-foreground text-sm">
              {pluralMessage({
                count: counts.openShifts,
                one: () => m.home_priority_shifts_one(),
                other: () =>
                  m.home_priority_shifts_other({ count: counts.openShifts }),
              })}{' '}
              {pluralMessage({
                count: counts.openDays,
                one: () => m.home_priority_days_one(),
                other: () =>
                  m.home_priority_days_other({ count: counts.openDays }),
              })}
            </p>
          ) : null}
          {openDays.length > 0 ? (
            <ul aria-hidden className="flex flex-wrap gap-1.5">
              {openDays.slice(0, SHOWN_DAYS).map(({ date }) => {
                const day = parseCalendarDay({ value: date.slice(0, 10) });
                return (
                  <li
                    key={date}
                    className="priority-day radius-control flex w-12 flex-col items-center py-1"
                  >
                    <span className="font-medium text-xs uppercase">
                      {formatWeekdayShort({ day, locale }).replace('.', '')}
                    </span>
                    <span className="font-semibold text-lg tabular-nums leading-6">
                      {Number(day.slice(8))}
                    </span>
                    {/* The month too: these days are in the asked cycle, often not this month. */}
                    <span className="text-xs opacity-75">
                      {formatMonthShort({ day, locale })}
                    </span>
                  </li>
                );
              })}
              {openDays.length > SHOWN_DAYS ? (
                <li className="priority-day radius-control flex w-12 items-center justify-center font-semibold text-sm">
                  {m.home_priority_more_days({
                    count: openDays.length - SHOWN_DAYS,
                  })}
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>
        <div className="dash-stub radius-surface flex @3xl:w-64 flex-col items-center gap-3 p-5 text-center">
          {daysLeft === null ? null : overdue || daysLeft < 0 ? (
            <span className="grid gap-0.5">
              <span className="font-semibold text-3xl tracking-tight">
                {m.home_priority_overdue_title()}
              </span>
              <span className="text-muted-foreground text-sm">
                {m.home_priority_overdue_hint()}
              </span>
            </span>
          ) : daysLeft === 0 ? (
            <span className="grid gap-0.5">
              <span className="font-semibold text-3xl tracking-tight">
                {m.home_priority_last_day()}
              </span>
              <span className="text-muted-foreground text-sm">
                {m.home_priority_last_day_hint()}
              </span>
            </span>
          ) : (
            <span className="grid gap-0.5">
              <span className="flex items-baseline justify-center gap-2">
                <span className="font-semibold text-5xl tabular-nums tracking-tight">
                  {daysLeft}
                </span>
                <span className="text-muted-foreground">
                  {pluralMessage({
                    count: daysLeft,
                    one: () => m.home_priority_left_unit_one(),
                    other: () => m.home_priority_left_unit_other(),
                  })}
                </span>
              </span>
              {answerBy ? (
                <span className="text-muted-foreground text-sm">
                  {m.home_priority_until({
                    date: formatLongCalendarDay({ day: answerBy, locale }),
                  })}
                </span>
              ) : null}
            </span>
          )}
          <Link
            to="/app/availability/$checkId"
            params={{ checkId: check.id }}
            className={cn(buttonVariants({ size: 'touch' }), 'dash-cta w-full')}
          >
            {m.home_priority_answer()}
          </Link>
        </div>
      </div>
    </section>
  );
}
