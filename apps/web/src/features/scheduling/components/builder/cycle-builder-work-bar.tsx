import { m } from '@church/i18n/messages';
import { EllipsisIcon } from 'lucide-react';
import { useId } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type {
  CycleBuilderWorkBarProps,
  EscalaMeterProps,
  WorkBarAction,
} from '@/features/scheduling/components/builder/cycle-builder-work-bar.types';
import { staffingStatusClasses } from '@/features/scheduling/utils/builder/cycle-builder-staffing.utils';
import { cn } from '@/lib/utils';

/**
 * Montar escala's work bar, under the header and not sticky: the screen switch
 * on its own row, then one surface of two columns, Respostas | Escala (side by
 * side from `xl`, stacked below). Each column holds a meter and, under it, the
 * actions on that meter. The Escala column ends in the one primary; below
 * `lg` the primary fills its row and the rest move into "Mais ações", unless
 * there is no primary, when they stay inline.
 */
export function CycleBuilderWorkBar({
  screenSwitch,
  answers,
  staffing,
  actions,
  primary,
  compact,
}: CycleBuilderWorkBarProps) {
  const reasonId = useId();
  const menu = compact && Boolean(primary) && actions.length > 0;
  const unavailable = actions.find((action) => action.unavailableReason);
  const renderButton = (action: WorkBarAction) => {
    const button = (
      <Button
        key={action.id}
        type="button"
        size={compact ? 'touch' : 'sm'}
        variant="outline"
        disabled={action.disabled}
        {...(action.unavailableReason && {
          'aria-disabled': 'true',
          'aria-describedby': reasonId,
          // Not `disabled`: focusable and tappable, so the reason reaches keyboard and touch too.
          className: 'aria-disabled:opacity-50',
        })}
        onClick={
          action.unavailableReason
            ? () => toast.info(action.unavailableReason)
            : action.onSelect
        }
      >
        {action.pending ? <Spinner /> : action.icon}
        {action.label}
      </Button>
    );
    if (!action.unavailableReason) return button;
    return (
      <Tooltip key={action.id}>
        <TooltipTrigger render={button} />
        <TooltipContent>{action.unavailableReason}</TooltipContent>
      </Tooltip>
    );
  };
  return (
    <div className="flex flex-col gap-3" data-testid="cycle-builder-work-bar">
      {screenSwitch ? (
        <div className="flex max-lg:*:w-full max-lg:[&_a]:flex-1 max-lg:[&_a]:justify-center">
          {screenSwitch}
        </div>
      ) : null}
      <div
        className={cn(
          'surface-panel grid overflow-hidden p-0',
          answers && 'xl:grid-cols-[5fr_7fr]',
        )}
        data-testid="cycle-builder-work-panel"
      >
        {answers ? (
          <div className="border-border border-b p-4 xl:border-r xl:border-b-0">
            {answers}
          </div>
        ) : null}
        <section
          aria-labelledby={`${reasonId}-title`}
          className="flex min-w-0 flex-col gap-3 p-4"
        >
          <EscalaMeter staffing={staffing} titleId={`${reasonId}-title`} />
          <div
            className="flex flex-wrap items-center gap-2"
            data-testid="cycle-builder-schedule-actions"
          >
            {menu ? null : actions.map(renderButton)}
            {primary ? (
              <div
                className={cn(
                  'flex lg:ml-auto',
                  compact && 'flex-1 *:min-h-11 *:flex-1 *:text-sm',
                )}
              >
                {primary}
              </div>
            ) : null}
            {menu ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      size="icon-touch"
                      variant="outline"
                      aria-label={m.builder_more_actions()}
                    >
                      <EllipsisIcon />
                    </Button>
                  }
                />
                <DropdownMenuContent align="end" className="w-auto min-w-48">
                  {actions.map((action) => (
                    <DropdownMenuItem
                      key={action.id}
                      className="min-h-11 text-sm"
                      disabled={action.disabled}
                      onClick={
                        action.unavailableReason
                          ? () => toast.info(action.unavailableReason)
                          : action.onSelect
                      }
                    >
                      {action.pending ? <Spinner /> : action.icon}
                      {action.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
          {unavailable?.unavailableReason ? (
            compact ? (
              // Touch has no hover: the reason is written out.
              <p id={reasonId} className="text-muted-foreground text-xs">
                {unavailable.unavailableReason}
              </p>
            ) : (
              <span id={reasonId} className="sr-only">
                {unavailable.unavailableReason}
              </span>
            )
          ) : null}
        </section>
      </div>
    </div>
  );
}

/** "Escala · X de Y vagas preenchidas · N%", its status-coloured track and the Shifts below target. */
function EscalaMeter({ staffing, titleId }: EscalaMeterProps) {
  const statusBarClass = staffingStatusClasses({
    percent: staffing.percent,
    hasRequirement: staffing.required > 0,
  }).bar;
  return (
    <div className="space-y-1.5" data-testid="cycle-builder-progress">
      <p className="flex items-baseline gap-2 text-sm">
        <span id={titleId} className="font-semibold">
          {m.builder_work_schedule_title()}
        </span>
        <span className="text-muted-foreground tabular-nums">
          {staffing.required > 0
            ? staffing.required === 1
              ? m.builder_header_filled_one({
                  filled: staffing.coveredPlaces,
                })
              : m.builder_header_filled({
                  filled: staffing.coveredPlaces,
                  needed: staffing.required,
                })
            : m.builder_header_no_staffing()}
        </span>
        {/* The number stays on `--foreground`: `--destructive` measures
            4.45:1 against the app background at 14px, just under the AA
            floor axe enforces (`a11y-builder.spec.ts`). The bar below
            carries the status colour, where a 3:1 non-text ratio applies. */}
        {staffing.required > 0 ? (
          <span className="ml-auto font-semibold tabular-nums">
            {staffing.percent}%
          </span>
        ) : null}
      </p>
      <span className="block h-1.5 overflow-hidden rounded-full bg-muted">
        <span
          className={cn('block h-full', statusBarClass)}
          style={{ width: `${Math.min(staffing.percent, 100)}%` }}
        />
      </span>
      <p className="text-muted-foreground text-xs">
        {staffing.shiftsBelowTarget > 0
          ? staffing.shiftsBelowTarget === 1
            ? m.builder_header_below_one()
            : m.builder_header_below_many({
                count: staffing.shiftsBelowTarget,
              })
          : m.builder_header_all_full()}
      </p>
    </div>
  );
}
