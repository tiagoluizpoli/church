import { now, today } from '@church/time';
import { useSetupProgress } from '@/features/home/components/church-section';
import { useScheduleInsights } from '@/features/home/components/home-insights';
import type { HomeSectionProps } from '@/features/home/components/home-section-props';
import { usePendingChecks } from '@/features/home/components/my-serving-section';
import { usePeopleCounts } from '@/features/home/components/summary-widgets';
import type { HomeCapacities } from '@/features/home/hooks/use-home-capacities';
import { deriveAgora } from '@/features/home/lib/agora';
import type { Agora } from '@/features/home/lib/agora.types';
import { useTimezone } from '@/shared/hooks/use-timezone';

export interface UseAgoraInput extends HomeSectionProps {
  capacities: HomeCapacities;
}

/**
 * The one thing Home asks for first, from the reads Home's widgets already make
 * (same query keys, so no extra request). `undefined` while a source loads; a
 * source that failed is left out, its widget shows the error.
 */
export function useAgora({
  capacities,
  ...props
}: UseAgoraInput): Agora | undefined {
  const { churchTimezone } = useTimezone();
  const checks = usePendingChecks({ ...props, enabled: capacities.serving });
  const setup = useSetupProgress({ ...props, enabled: capacities.church });
  const people = usePeopleCounts({ ...props, enabled: capacities.church });
  const insights = useScheduleInsights({
    ...props,
    scope: capacities.leadershipScope,
    enabled: capacities.leadership,
  });
  const sources = [
    capacities.serving && checks.query,
    capacities.church && setup,
    capacities.church && people,
    capacities.leadership && insights,
  ].filter((query) => query !== false);
  if (sources.some((query) => query.isPending)) return undefined;
  const focus = insights.data?.focus;
  return deriveAgora({
    churchDay: today({ instant: now(), timeZone: churchTimezone }),
    checks: checks.query.data ? checks.pending : undefined,
    setupDone: setup.data?.hasEverSentCycle,
    focus,
    focusAvailability: insights.data?.cycles.find(
      (cycle) => cycle.cycleId === focus?.cycleId,
    ),
    withoutMinistry: people.data?.counts.withoutMinistry,
  });
}
