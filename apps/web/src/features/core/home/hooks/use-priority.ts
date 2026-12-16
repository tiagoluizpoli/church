import { now, today } from '@lunalabs/time';
import type {
  UsePriorityInput,
  UseSectionPriorityInput,
} from './use-priority.types';
import { lowestRank } from '@/features/core/home/lib/priority';
import type { PriorityCandidate } from '@/shared/components/home-priority.types';
import { useTimezone } from '@/shared/hooks/use-timezone';

/**
 * The one thing Home asks for first: the lowest-ranked candidate of every
 * Module's sources, from the reads Home's widgets already make (same query
 * keys, so no extra request). `undefined` while a source loads, `null` when
 * nothing waits; a source that failed is left out, its widget shows the error.
 */
export function usePriority({
  sources,
  ...input
}: UsePriorityInput): PriorityCandidate | null | undefined {
  const { churchTimezone } = useTimezone();
  const churchDay = today({ instant: now(), timeZone: churchTimezone });
  // The route's list is fixed, so every render calls the same source hooks in the same order.
  const answers = sources.map((source) => source({ ...input, churchDay }));
  if (answers.some(({ pending }) => pending)) return undefined;
  const candidates = answers.flatMap((answer) => answer.candidates);
  return lowestRank({ candidates });
}

/** The priority when it belongs to `section`, for that section's own place; otherwise `undefined`. */
export function useSectionPriority({
  section,
  ...input
}: UseSectionPriorityInput): PriorityCandidate | undefined {
  const priority = usePriority(input);
  return priority?.role === section ? priority : undefined;
}
