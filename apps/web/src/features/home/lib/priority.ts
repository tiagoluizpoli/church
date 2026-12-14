import type {
  ChurchPrioritiesInput,
  ChurchPriority,
  LowestRankInput,
} from './priority.types';
import type {
  PriorityRank,
  RankedPriority,
} from '@/shared/components/home-priority.types';

/** Core's places in Home's priority order: setup right after an overdue answer, people without a Ministry last. */
export const CHURCH_PRIORITY_RANK: Record<
  ChurchPriority['kind'],
  PriorityRank
> = {
  setup: { rank: 20, role: 'church' },
  'people-without-ministry': { rank: 60, role: 'church' },
};

/** Unfinished Church setup, and people without a Ministry. */
export function churchPriorities({
  setupDone,
  withoutMinistry,
}: ChurchPrioritiesInput): RankedPriority<ChurchPriority>[] {
  const priorities: ChurchPriority[] = [];
  if (setupDone === false) priorities.push({ kind: 'setup' });
  if (withoutMinistry)
    priorities.push({
      kind: 'people-without-ministry',
      count: withoutMinistry,
    });
  return priorities.map((priority) => ({
    ...CHURCH_PRIORITY_RANK[priority.kind],
    priority,
  }));
}

/** The one thing Home asks for first: the lowest rank (the earlier source on a tie), or `null` when nothing waits. */
export function lowestRank<C extends PriorityRank>({
  candidates,
}: LowestRankInput<C>): C | null {
  return candidates.reduce<C | null>(
    (lowest, candidate) =>
      !lowest || candidate.rank < lowest.rank ? candidate : lowest,
    null,
  );
}
