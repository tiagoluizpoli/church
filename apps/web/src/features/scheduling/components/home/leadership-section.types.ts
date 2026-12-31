import type { ReactNode } from 'react';
import type { HomeSectionProps } from '@/shared/components/home-section-props.types';

export interface LeadershipSectionProps extends HomeSectionProps {
  scope: string;
}

export interface SchedulingFocusProps extends LeadershipSectionProps {
  /** Core's priority line when the priority is the leader's; the list takes the row alone otherwise. */
  priority?: ReactNode;
}

export interface HomeSchedulesInput extends LeadershipSectionProps {
  enabled?: boolean;
}
