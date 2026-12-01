import { m } from '@church/i18n/messages';
import { Link, useMatchRoute } from '@tanstack/react-router';
import { cn } from '@/lib/utils';

interface ScheduleScreenSwitchProps {
  ministryId: string;
  cycleId: string;
  className?: string;
}

const option = cn(
  'radius-control inline-flex min-h-11 items-center whitespace-nowrap px-3 font-medium text-muted-foreground text-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:min-h-7',
  'data-[status=active]:bg-background data-[status=active]:text-foreground data-[status=active]:shadow-sm',
);

/**
 * "Horários · Montar escala": each side is its own address, like tabs, the
 * current one marked. Both screens show it in the same place: first in the
 * action row under the header, on a line of its own, full width, below `lg`.
 */
export function ScheduleScreenSwitch({
  ministryId,
  cycleId,
  className,
}: ScheduleScreenSwitchProps) {
  const params = { ministryId, cycleId };
  const onAssign = Boolean(
    useMatchRoute()({
      to: '/app/schedules/$ministryId/$cycleId/assign',
      params,
    }),
  );
  return (
    <div
      className={cn(
        'flex max-lg:*:w-full max-lg:[&_a]:flex-1 max-lg:[&_a]:justify-center',
        className,
      )}
      data-testid="schedule-screen-switch-row"
    >
      <nav
        aria-label={m.schedule_switch_label()}
        className="radius-control inline-flex shrink-0 gap-0.5 bg-muted p-[3px]"
      >
        <Link
          to="/app/schedules/$ministryId/$cycleId"
          params={params}
          // Fuzzy keeps an open block (`/slots/…`) current, but would also match `/assign`.
          activeOptions={{ exact: onAssign, includeSearch: false }}
          className={option}
        >
          {m.schedule_switch_prepare()}
        </Link>
        <Link
          to="/app/schedules/$ministryId/$cycleId/assign"
          params={params}
          activeOptions={{ includeSearch: false }}
          className={option}
        >
          {m.schedule_switch_assign()}
        </Link>
      </nav>
    </div>
  );
}
