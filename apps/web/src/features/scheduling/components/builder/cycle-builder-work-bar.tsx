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
import { Progress } from '@/components/ui/progress';
import { Spinner } from '@/components/ui/spinner';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type {
  CycleBuilderWorkBarProps,
  StaffingMeterProps,
  WorkBarAction,
} from '@/features/scheduling/components/builder/cycle-builder-work-bar.types';
import {
  MeterLine,
  meterTrackClassName,
} from '@/features/scheduling/components/builder/meter-line';
import { staffingStatusClasses } from '@/features/scheduling/utils/builder/cycle-builder-staffing.utils';
import { cn } from '@/lib/utils';

/**
 * Montar escala's action row, under the header and not sticky: the screen
 * switch and the Schedule's secondary actions on the left; on the right the
 * answers actions beside the Respostas and Vagas meters, then the primary.
 * Below `lg` the switch takes its own line, the primary fills the next beside
 * "Mais ações", unless there is no primary, when the actions stay inline.
 */
export function CycleBuilderWorkBar({
  screenSwitch,
  meterActions,
  meters,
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
    <div
      className="flex flex-wrap items-center gap-2"
      data-testid="cycle-builder-work-bar"
    >
      {screenSwitch ? (
        <div className="flex items-center gap-2 max-lg:w-full max-lg:*:flex-1">
          {screenSwitch}
          <span
            aria-hidden="true"
            className="mx-1 h-6 w-px bg-border max-lg:hidden"
          />
        </div>
      ) : null}
      <div className="contents" data-testid="cycle-builder-schedule-actions">
        {menu ? null : actions.map(renderButton)}
        {/* Right side: the answers actions beside the meters they read, then the primary. */}
        <div className="flex items-center gap-2 max-lg:contents lg:ml-auto">
          {meterActions}
          {meters ? (
            <div className="builder-work-bar-meter grid w-full gap-y-1 lg:w-72">
              {meters}
            </div>
          ) : null}
        </div>
        {primary ? (
          <div
            className={cn(
              'flex',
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
                  // Dense for a mouse; a finger keeps 44px.
                  className="md:pointer-fine:size-8"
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
          <p id={reasonId} className="w-full text-muted-foreground text-xs">
            {unavailable.unavailableReason}
          </p>
        ) : (
          <span id={reasonId} className="sr-only">
            {unavailable.unavailableReason}
          </span>
        )
      ) : null}
    </div>
  );
}

/** "Vagas ━━ 0/168", under Respostas; the colour carries the staffing state, the sentence the bar's accessible value. */
export function StaffingMeter({ staffing }: StaffingMeterProps) {
  const titleId = useId();
  const statusBarClass = staffingStatusClasses({
    percent: staffing.percent,
    hasRequirement: staffing.required > 0,
  }).bar;
  const sentence =
    staffing.required > 0
      ? staffing.required === 1
        ? m.builder_header_filled_one({ filled: staffing.coveredPlaces })
        : m.builder_header_filled({
            filled: staffing.coveredPlaces,
            needed: staffing.required,
          })
      : m.builder_header_no_staffing();
  return (
    <MeterLine
      testId="cycle-builder-progress"
      titleId={titleId}
      title={m.builder_meter_places()}
      value={
        staffing.required > 0
          ? m.builder_meter_ratio({
              done: staffing.coveredPlaces,
              total: staffing.required,
            })
          : ''
      }
      note={staffing.required > 0 ? undefined : m.builder_meter_no_places()}
      track={
        <Progress
          aria-labelledby={titleId}
          aria-valuetext={sentence}
          value={Math.min(staffing.percent, 100)}
          trackClassName={meterTrackClassName}
          indicatorClassName={statusBarClass}
        />
      }
    />
  );
}
