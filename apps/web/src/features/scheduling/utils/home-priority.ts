import type {
  CheckPrioritiesInput,
  CheckPriority,
  FocusPrioritiesInput,
  FocusPriority,
  PriorityCheck,
  PriorityFocus,
  SchedulingPriority,
} from './home-priority.types';
import type {
  PriorityRank,
  RankedPriority,
} from '@/shared/components/home-priority.types';

/** Scheduling's places in Home's priority order; Core's setup sits between overdue and the gap, people without a Ministry after the pending answer. */
export const SCHEDULING_PRIORITY_RANK: Record<
  SchedulingPriority['kind'],
  PriorityRank
> = {
  'check-overdue': { rank: 10, role: 'serving' },
  'coverage-gap': { rank: 30, role: 'scheduling' },
  'swap-requests': { rank: 35, role: 'scheduling' },
  unanswered: { rank: 40, role: 'scheduling' },
  'check-pending': { rank: 50, role: 'serving' },
};

const answerDay = (check: PriorityCheck) => check.answerBy?.slice(0, 10);

const ranked = <P extends SchedulingPriority>(
  priority: P,
): RankedPriority<P> => ({
  ...SCHEDULING_PRIORITY_RANK[priority.kind],
  priority,
});

/**
 * The caller's availability request due first: overdue once its answer day
 * is before the Church's today, otherwise pending. Undated checks sort last;
 * equal days keep server order.
 */
export function checkPriorities({
  churchDay,
  checks = [],
}: CheckPrioritiesInput): RankedPriority<CheckPriority>[] {
  const first = checks.reduce<{ check: PriorityCheck; day: string } | null>(
    (earliest, check) => {
      const day = answerDay(check) ?? '9999';
      return earliest && earliest.day.localeCompare(day) <= 0
        ? earliest
        : { check, day };
    },
    null,
  );
  if (!first) return [];
  return [
    ranked({
      kind: first.day < churchDay ? 'check-overdue' : 'check-pending',
      check: first.check,
    }),
  ];
}

/** The focus Cycle's biggest staffing gap (server order on a tie) and its unanswered availability, and the Swap requests that wait. */
export function focusPriorities({
  focus,
  focusAvailability,
  firstSwapRequest,
}: FocusPrioritiesInput): RankedPriority<FocusPriority>[] {
  const priorities: RankedPriority<FocusPriority>[] = [];
  if (firstSwapRequest)
    priorities.push(ranked({ kind: 'swap-requests', ...firstSwapRequest }));
  if (!focus) return priorities;
  const gap = focus.ministries.reduce<
    PriorityFocus['ministries'][number] | null
  >(
    (worst, ministry) =>
      ministry.needed - ministry.filled >
      (worst ? worst.needed - worst.filled : 0)
        ? ministry
        : worst,
    null,
  );
  if (gap)
    priorities.push(
      ranked({
        kind: 'coverage-gap',
        ministryId: gap.ministryId,
        ministryName: gap.name,
        cycleId: focus.cycleId,
        cycleName: focus.name,
        open: gap.needed - gap.filled,
        filled: gap.filled,
        needed: gap.needed,
      }),
    );
  const unanswered = focusAvailability
    ? focusAvailability.asked - focusAvailability.answered
    : 0;
  if (focusAvailability && unanswered > 0)
    priorities.push(
      ranked({
        kind: 'unanswered',
        cycleName: focus.name,
        count: unanswered,
        asked: focusAvailability.asked,
        answered: focusAvailability.answered,
      }),
    );
  return priorities;
}
