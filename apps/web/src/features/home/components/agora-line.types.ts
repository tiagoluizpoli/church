import type { ReactNode } from 'react';
import type { HomeSectionProps } from '@/features/home/components/home-section-props';
import type { HomeCapacities } from '@/features/home/hooks/use-home-capacities';
import type { Agora, AgoraCheck } from '@/features/home/lib/agora';

export interface AgoraLineProps extends HomeSectionProps {
  capacities: HomeCapacities;
}

export interface AgoraContentInput {
  agora: Exclude<Agora, { kind: 'calm' }>;
}

/** The sentence and its one action for each kind of Agora. */
export interface AgoraContent {
  sentence: string;
  action: ReactNode;
}

export interface AgoraCheckCardProps {
  check: AgoraCheck;
  overdue: boolean;
}
