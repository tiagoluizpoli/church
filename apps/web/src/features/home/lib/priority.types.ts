import type { PriorityRank } from '@/shared/components/home-priority.types';

export type ChurchPriority =
  | { kind: 'setup' }
  | { kind: 'people-without-ministry'; count: number };

/** Each source is absent when the caller does not hold it or it has not loaded. */
export interface ChurchPrioritiesInput {
  setupDone?: boolean;
  withoutMinistry?: number;
}

export interface LowestRankInput<C extends PriorityRank> {
  candidates: C[];
}
