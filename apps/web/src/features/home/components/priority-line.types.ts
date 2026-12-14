import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type {
  Priority,
  PriorityCheck,
} from '@/features/home/lib/priority.types';
import type { HomeSectionProps } from '@/shared/components/home-section-props.types';
import type { HomeRole } from '@/shared/components/home-widget-registry.types';
import type { HomeCapacities } from '@/shared/hooks/use-home-capacities.types';

export interface PriorityLineProps extends HomeSectionProps {
  capacities: HomeCapacities;
  /** `church` in the church section; omitted at the page top, which says only "nothing waits". */
  section?: Extract<HomeRole, 'church'>;
}

export interface PriorityContentInput {
  /** The kinds that are not the caller's own availability request (that one has its own card). */
  priority: Exclude<
    Priority,
    { kind: 'calm' } | { kind: 'check-pending' } | { kind: 'check-overdue' }
  >;
}

/** A leader's or admin's Priority, for the spotlight card. */
export interface PrioritySpotlightProps {
  priority: PriorityContentInput['priority'];
}

export interface SpotlightPriority {
  priority: Priority;
}

/** A share behind the sentence, shown big in the tile with its meter. */
export interface PriorityFact {
  /** Whole percent, 0–100. */
  share: number;
  unit: string;
  caption: string;
}

/** The sentence, its icon, the fact behind it and its one action, for each leader kind of Priority. */
export interface PriorityContent {
  icon: LucideIcon;
  sentence: string;
  fact?: PriorityFact;
  action: ReactNode;
}

export interface PriorityCheckCardProps {
  check: PriorityCheck;
  overdue: boolean;
}

export interface ShareInput {
  part: number;
  whole: number;
}
