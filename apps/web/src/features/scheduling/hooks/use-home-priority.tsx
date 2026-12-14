import { FocusPrioritySpotlight } from '@/features/scheduling/components/home/focus-priority-spotlight';
import { useScheduleInsights } from '@/features/scheduling/components/home/home-insights';
import { usePendingChecks } from '@/features/scheduling/components/home/my-serving-section';
import { PriorityCheckCard } from '@/features/scheduling/components/home/priority-check';
import {
  checkPriorities,
  focusPriorities,
} from '@/features/scheduling/utils/home-priority';
import type {
  PriorityAnswer,
  PrioritySourceInput,
} from '@/shared/components/home-priority.types';

/** Scheduling's priority candidate for a serving caller: their availability request due first, overdue or pending. */
export function useServingPriority({
  capacities,
  churchDay,
  ...props
}: PrioritySourceInput): PriorityAnswer {
  const { query, pending } = usePendingChecks({
    ...props,
    enabled: capacities.serving,
  });
  if (!capacities.serving) return { pending: false, candidates: [] };
  if (query.isPending) return { pending: true, candidates: [] };
  const checks = query.data ? pending : undefined;
  return {
    pending: false,
    candidates: checkPriorities({ churchDay, checks }).map(
      ({ priority, ...rank }) => ({
        ...rank,
        id: priority.check.id,
        display: (
          <PriorityCheckCard
            check={priority.check}
            overdue={priority.kind === 'check-overdue'}
          />
        ),
      }),
    ),
  };
}

/** Scheduling's priority candidates for a leader: the focus Cycle's biggest gap and its unanswered availability. */
export function useLeadershipPriority({
  capacities,
  ...props
}: PrioritySourceInput): PriorityAnswer {
  const insights = useScheduleInsights({
    ...props,
    scope: capacities.leadershipScope,
    enabled: capacities.leadership,
  });
  if (!capacities.leadership) return { pending: false, candidates: [] };
  if (insights.isPending) return { pending: true, candidates: [] };
  const focus = insights.data?.focus;
  const focusAvailability = insights.data?.cycles.find(
    (cycle) => cycle.cycleId === focus?.cycleId,
  );
  return {
    pending: false,
    candidates: focusPriorities({ focus, focusAvailability }).map(
      ({ priority, ...rank }) => ({
        ...rank,
        id: priority.kind,
        display: <FocusPrioritySpotlight priority={priority} />,
      }),
    ),
  };
}
