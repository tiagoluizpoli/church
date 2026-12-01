import { m } from '@church/i18n/messages';
import { TriangleAlertIcon } from 'lucide-react';
import type { CycleBuilderShiftSummary } from '../../../hooks/use-cycle-builder';
import { countCoveredPlaces } from '../../../utils/builder/cycle-builder-staffing.utils';
import { coverageTone } from '../../participation-prepare.utils';
import type { BlockAvailability } from '@/features/scheduling/hooks/use-block-availability.types';
import { cn } from '@/lib/utils';

interface CycleBuilderShiftFooterProps {
  shift: CycleBuilderShiftSummary;
  /** Answered available for the Shift's block; absent before asking. */
  available?: number;
  blockAvailability?: BlockAvailability;
}

/**
 * "X de Y escalados · N disponíveis". The available count warns, with an icon so
 * colour is not the only sign, when the shortfall is real by the Schedule page's
 * coverage rule and the Shift still has open places; never on a past Cycle.
 */
export function CycleBuilderShiftFooter({
  shift,
  available,
  blockAvailability,
}: CycleBuilderShiftFooterProps) {
  const needed = shift.requirements.reduce(
    (total, requirement) => total + requirement.peopleNeeded,
    0,
  );
  const assigned = countCoveredPlaces(shift);
  const short =
    available !== undefined &&
    blockAvailability !== undefined &&
    !blockAvailability.past &&
    assigned < needed &&
    coverageTone({
      available,
      needed,
      pending: blockAvailability.pending,
      answersClosed: blockAvailability.answersClosed,
    }) !== 'neutral';
  return (
    <p
      className="flex items-center justify-end gap-1.5 border-t pt-2 text-muted-foreground"
      data-testid={`cycle-shift-footer-${shift.shiftId}`}
    >
      <span className="font-semibold text-foreground tabular-nums">
        {m.builder_ui_shift_assigned({ assigned, needed })}
      </span>
      {available === undefined ? null : (
        <>
          <span aria-hidden="true">{' · '}</span>
          <span
            className={cn(
              'inline-flex items-center gap-1 tabular-nums',
              short && 'font-semibold text-amber-700 dark:text-amber-300',
            )}
          >
            {short ? (
              <TriangleAlertIcon
                role="img"
                aria-label={m.builder_ui_shift_short_available()}
                className="size-3 shrink-0"
              />
            ) : null}
            {available === 1
              ? m.builder_ui_shift_available_one()
              : m.builder_ui_shift_available_many({ count: available })}
          </span>
        </>
      )}
    </p>
  );
}
