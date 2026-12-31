import type { ReactNode } from 'react';
import type { HomeSectionProps } from '@/shared/components/home-section-props.types';
import type { HomeRole } from '@/shared/components/home-widget-registry.types';
import type { HomeCapacities } from '@/shared/hooks/use-home-capacities.types';

/** Where a priority sits in Home's one order (lowest first) and which section shows it. */
export interface PriorityRank {
  /** Lower comes first; each Module spaces its ranks so others fit between. */
  rank: number;
  role: HomeRole;
}

/** A Module's priority with its rank, before it is given a display. */
export interface RankedPriority<P> extends PriorityRank {
  priority: P;
}

/** One thing a Module says could need the caller first, with its own display. */
export interface PriorityCandidate extends PriorityRank {
  /** What it is about (the availability check's id, or its kind); its section shows it only once. */
  id: string;
  /** What its section shows when it is the lowest rank. */
  display: ReactNode;
}

export interface PrioritySourceInput extends HomeSectionProps {
  capacities: HomeCapacities;
  /** The Church's today, `YYYY-MM-DD`. */
  churchDay: string;
}

/** A source's candidates; `pending` while a read it holds loads. A source the caller does not hold answers none. */
export interface PriorityAnswer {
  pending: boolean;
  candidates: PriorityCandidate[];
}

/**
 * A hook a Module gives Home for its priority candidates. Home calls each
 * source of a list fixed for the page's life, so the hooks run in one order.
 */
export type PrioritySource = (input: PrioritySourceInput) => PriorityAnswer;
