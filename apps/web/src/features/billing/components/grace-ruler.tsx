import { m } from '@church/i18n/messages';
import {
  compareCalendarDays,
  now,
  parseCalendarDay,
  today,
} from '@lunalabs/time';
import { useId } from 'react';
import { billDay, billMonth } from './bill-text';
import type { GraceRulerProps } from './overdue.types';
import { cn } from '@/lib/utils';
import { useTimezone } from '@/shared/hooks/use-timezone';

/**
 * The Grace Period of the Bill that locks first: its dates in order, the ones
 * reached filled in, with today marked, then what comes next once locked. A
 * column on a phone, a row from md.
 */
export function GraceRuler({
  bill,
  isOneOfSeveral,
  lockWaiting,
  modulesOffOn,
}: GraceRulerProps) {
  const titleId = useId();
  const { churchTimezone: timeZone } = useTimezone();
  const churchToday = today({ instant: now(), timeZone });
  const { dueOn, reminderOn, lastNoticeOn, lockOn } = bill;
  const dated = [
    { label: m.billing_grace_ruler_due(), value: dueOn },
    ...(reminderOn
      ? [{ label: m.billing_grace_ruler_reminder(), value: reminderOn }]
      : []),
    { label: m.billing_grace_ruler_last_notice(), value: lastNoticeOn },
    ...(lockWaiting
      ? []
      : [{ label: m.billing_grace_ruler_lock(), value: lockOn }]),
    ...(modulesOffOn
      ? [{ label: m.billing_grace_ruler_off(), value: modulesOffOn }]
      : []),
  ].map(({ label, value }) => {
    const sinceDay = compareCalendarDays({
      left: parseCalendarDay({ value }),
      right: churchToday,
    });
    return {
      label,
      date: billDay(value),
      reached: sinceDay <= 0,
      isToday: sinceDay === 0,
    };
  });
  // Today stands on its own between two dates, or marks the date it falls on.
  const todayFallsOnDate = dated.some(({ isToday }) => isToday);
  const nextAt = dated.findIndex(({ reached }) => !reached);
  const todayStep = {
    label: m.billing_grace_ruler_today(),
    date: billDay(churchToday),
    reached: true,
    isToday: true,
  };
  const at = nextAt === -1 ? dated.length : nextAt;
  const steps = todayFallsOnDate
    ? [...dated]
    : [...dated.slice(0, at), todayStep, ...dated.slice(at)];
  if (lockWaiting) {
    steps.push({
      label: m.billing_grace_ruler_lock(),
      date: m.billing_grace_ruler_after_event(),
      reached: false,
      isToday: false,
    });
  }

  return (
    <section
      aria-labelledby={titleId}
      className="surface-panel workspace-panel-lg space-y-3"
    >
      <h2 id={titleId} className="workspace-section-title">
        {isOneOfSeveral
          ? m.billing_grace_ruler_title_month({ month: billMonth(bill.month) })
          : m.billing_grace_ruler_title()}
      </h2>
      <ol className="flex flex-col gap-3 md:flex-row md:gap-2">
        {steps.map(({ label, date, reached, isToday }) => (
          <li
            key={label}
            aria-current={isToday ? 'date' : undefined}
            className={cn(
              'flex items-center gap-2 md:flex-1 md:flex-col md:items-start md:border-t-2 md:pt-2',
              reached ? 'md:border-primary' : 'md:border-border',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'size-2.5 shrink-0 rounded-full border border-primary md:hidden',
                reached && 'bg-primary',
              )}
            />
            <span className={cn('text-sm', isToday && 'font-semibold')}>
              {label}
              {isToday && todayFallsOnDate
                ? ` · ${m.billing_grace_ruler_today()}`
                : null}
            </span>
            <span className="ms-auto text-muted-foreground text-sm tabular-nums md:ms-0">
              {date}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
