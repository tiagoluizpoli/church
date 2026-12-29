import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  calendarDaysBetween,
  compareInstants,
  formatWeekdayInSentence,
  minutesBetween,
  now,
  parseInstant,
  today,
} from '@lunalabs/time';
import { useEffect, useId, useState } from 'react';
import type {
  DurationProps,
  ShiftLiveStatusProps,
} from '@/features/scheduling/components/home/my-serving-section.types';
import { cn } from '@/lib/utils';
import { AnimatedNumber } from '@/shared/components/animated-number';
import { dayOf, formatTimeOf } from '@/shared/utils/church-time';

const TICK_MS = 30_000;
const RING = 2 * Math.PI * 52;

/** The current instant, refreshed every 30 seconds while mounted. */
function useNow() {
  const [instant, setInstant] = useState(now);
  useEffect(() => {
    const timer = window.setInterval(() => setInstant(now()), TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
  return instant;
}

/** "2 h 15 min" with the numbers large and the units small; each number counts when it changes. */
function Duration({ minutes, compact = false }: DurationProps) {
  const size = compact ? 'text-4xl tracking-tight' : 'text-5xl tracking-tight';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return (
    <span className="flex items-baseline gap-1 font-semibold tabular-nums">
      {hours > 0 ? (
        <>
          <AnimatedNumber value={hours} className={size} />
          <span className="mr-1.5 text-lg text-muted-foreground">
            {m.home_live_hours_unit()}
          </span>
        </>
      ) : null}
      <AnimatedNumber value={rest} className={size} />
      <span className="text-lg text-muted-foreground">
        {m.home_live_minutes_unit()}
      </span>
    </span>
  );
}

/**
 * The next shift, live: days away while it is days away, hours and minutes on
 * its day, and once it starts a ring that fills from its start to its end with
 * the time left; nothing once it has ended. Updates every 30 seconds; numbers
 * count to their new value.
 */
export function ShiftLiveStatus({
  startTime,
  endTime,
  timeZone,
  stacked = false,
}: ShiftLiveStatusProps) {
  const instant = useNow();
  const ringId = useId();
  const start = parseInstant({ value: startTime });
  const end = parseInstant({ value: endTime });
  const startLabel = formatTimeOf({ value: startTime, timeZone });

  // Judged on the ticking clock, not the server's state: a stored or idle copy may be hours old.
  if (compareInstants({ left: instant, right: end }) >= 0) return null;
  if (compareInstants({ left: instant, right: start }) >= 0) {
    const length = Math.max(1, minutesBetween({ start, end }));
    const left = Math.max(0, minutesBetween({ start: instant, end }));
    const done = Math.min(1, Math.max(0, 1 - left / length));
    return (
      <div
        className={cn(
          'flex items-center gap-5',
          stacked && 'flex-col gap-3 text-center',
        )}
      >
        <svg
          viewBox="0 0 120 120"
          className={cn('shrink-0 -rotate-90', stacked ? 'size-20' : 'size-32')}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(done * 100)}
          aria-label={m.my_schedule_in_progress()}
        >
          <circle
            cx="60"
            cy="60"
            r="52"
            className="fill-none stroke-muted"
            strokeWidth="10"
          />
          <defs>
            <linearGradient id={ringId} x1="0" y1="0" x2="1" y2="1">
              <stop
                offset="0%"
                stopColor="var(--dash-ring-from, var(--color-primary))"
              />
              <stop
                offset="100%"
                stopColor="var(--dash-ring-to, var(--color-primary))"
              />
            </linearGradient>
          </defs>
          <circle
            cx="60"
            cy="60"
            r="52"
            stroke={`url(#${ringId})`}
            className="fill-none transition-[stroke-dashoffset] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={RING}
            strokeDashoffset={RING * (1 - done)}
          />
        </svg>
        <div className={cn('grid gap-1', stacked && 'justify-items-center')}>
          <span className="flex items-center gap-2 font-semibold text-primary text-sm">
            <span className="relative flex size-2.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/60 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2.5 rounded-full bg-primary" />
            </span>
            {m.my_schedule_in_progress()}
          </span>
          <Duration minutes={left} compact={stacked} />
          <span className="text-muted-foreground text-sm">
            {m.home_live_left()}
            {stacked ? <br /> : ' · '}
            {m.home_live_ends_at({
              time: formatTimeOf({ value: endTime, timeZone }),
            })}
          </span>
        </div>
      </div>
    );
  }

  const days = calendarDaysBetween({
    start: today({ instant, timeZone }),
    end: dayOf({ value: startTime, timeZone }),
  });
  if (days <= 0)
    return (
      <div className={cn('grid gap-1', stacked && 'justify-items-center')}>
        <span className="font-semibold text-primary text-sm">
          {m.home_live_today()} · {m.home_live_starts_at({ time: startLabel })}
        </span>
        <Duration
          minutes={Math.max(0, minutesBetween({ start: instant, end: start }))}
          compact={stacked}
        />
      </div>
    );
  return (
    <div className={cn('grid gap-1', stacked && 'justify-items-center')}>
      <span className="font-semibold text-muted-foreground text-sm">
        {days === 1 ? m.home_live_tomorrow() : m.home_live_in()}
      </span>
      {days === 1 ? (
        <span className="font-semibold text-5xl tracking-tight">
          {startLabel}
        </span>
      ) : (
        <span className="flex items-baseline gap-2 font-semibold tabular-nums">
          <AnimatedNumber value={days} className="text-5xl tracking-tight" />
          <span className="text-lg text-muted-foreground">
            {m.home_live_days()}
          </span>
        </span>
      )}
      {/* Past six days "domingo" would name the wrong Sunday; the card has the date. */}
      {days <= 6 ? (
        <span className="text-muted-foreground text-sm">
          {m.home_live_weekday_at({
            weekday: formatWeekdayInSentence({
              day: dayOf({ value: startTime, timeZone }),
              locale: getLocale(),
            }),
            time: startLabel,
          })}
        </span>
      ) : null}
    </div>
  );
}
