import { useSetupProgress } from '@/features/core/home/components/church-section';
import { ChurchPrioritySpotlight } from '@/features/core/home/components/priority-line';
import { usePeopleCounts } from '@/features/core/home/components/summary-widgets';
import { churchPriorities } from '@/features/core/home/lib/priority';
import type {
  PriorityAnswer,
  PrioritySourceInput,
} from '@/shared/components/home-priority.types';

/** Core's priority candidates for a ChurchAdmin: unfinished setup, and people without a Ministry. */
export function useChurchPriority({
  capacities,
  ...props
}: PrioritySourceInput): PriorityAnswer {
  const setup = useSetupProgress({ ...props, enabled: capacities.church });
  const people = usePeopleCounts({ ...props, enabled: capacities.church });
  if (!capacities.church) return { pending: false, candidates: [] };
  if (setup.isPending || people.isPending)
    return { pending: true, candidates: [] };
  const priorities = churchPriorities({
    setupDone: setup.data?.hasEverOpenedCycle,
    withoutMinistry: people.data?.counts.withoutMinistry,
  });
  return {
    pending: false,
    candidates: priorities.map(({ priority, ...rank }) => ({
      ...rank,
      id: priority.kind,
      display: <ChurchPrioritySpotlight priority={priority} />,
    })),
  };
}
