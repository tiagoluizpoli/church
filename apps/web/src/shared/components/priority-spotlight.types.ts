import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** A share behind the sentence, shown big in the tile with its meter. */
export interface PriorityFact {
  /** Whole percent, 0–100. */
  share: number;
  unit: string;
  caption: string;
}

/** The sentence, its icon, the fact behind it and its one action, for a leader's or admin's priority. */
export interface PriorityContent {
  icon: LucideIcon;
  sentence: string;
  fact?: PriorityFact;
  action: ReactNode;
}

export interface PrioritySpotlightProps {
  content: PriorityContent;
}
