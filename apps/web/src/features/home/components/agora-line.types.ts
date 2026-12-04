import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { HomeSectionProps } from '@/features/home/components/home-section-props';
import type { HomeCapacities } from '@/features/home/hooks/use-home-capacities';
import type { Agora, AgoraCheck } from '@/features/home/lib/agora.types';

export interface AgoraLineProps extends HomeSectionProps {
  capacities: HomeCapacities;
}

export interface AgoraContentInput {
  /** The kinds that are not the caller's own availability request (that one has its own card). */
  agora: Exclude<
    Agora,
    { kind: 'calm' } | { kind: 'check-pending' } | { kind: 'check-overdue' }
  >;
}

/** A share behind the sentence, shown big in the tile with its meter. */
export interface AgoraFact {
  /** Whole percent, 0–100. */
  share: number;
  unit: string;
  caption: string;
}

/** The sentence, its icon, the fact behind it and its one action, for each leader kind of Agora. */
export interface AgoraContent {
  icon: LucideIcon;
  sentence: string;
  fact?: AgoraFact;
  action: ReactNode;
}

export interface AgoraCheckCardProps {
  check: AgoraCheck;
  overdue: boolean;
}

export interface ShareInput {
  part: number;
  whole: number;
}
