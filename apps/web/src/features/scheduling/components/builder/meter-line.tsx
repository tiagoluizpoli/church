import type { MeterLineProps } from '@/features/scheduling/components/builder/meter-line.types';
import { cn } from '@/lib/utils';

/**
 * The meters' thin, rounded track, in the border tone: the muted tone vanishes
 * on the page background, so an empty meter would look like no meter.
 */
export const meterTrackClassName = 'h-1 rounded-full bg-border';

/**
 * One compact meter row under the header badges: "Label ━━━━ 42/58 note".
 * Labels share one column so the two tracks start and end together; the
 * full sentence rides on the track's accessible value, not on screen.
 */
export function MeterLine({
  titleId,
  title,
  value,
  note,
  noteTone,
  track,
  testId,
}: MeterLineProps) {
  return (
    <div
      className="col-span-4 grid grid-cols-subgrid items-center gap-x-2 text-xs"
      data-testid={testId}
    >
      <span id={titleId} className="text-muted-foreground">
        {title}
      </span>
      <div className="min-w-0">{track}</div>
      <span className="text-right font-medium tabular-nums">{value}</span>
      <span
        className={cn(
          'whitespace-nowrap',
          noteTone === 'danger'
            ? 'text-destructive'
            : noteTone === 'warning'
              ? 'text-amber-700 dark:text-amber-300'
              : 'text-muted-foreground',
        )}
      >
        {note}
      </span>
    </div>
  );
}
