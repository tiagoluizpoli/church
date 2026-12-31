import type { AvailabilityAnswer } from '@/features/scheduling/volunteers/hooks/use-availability-answer';

export interface AvailabilityAnswerActionsProps {
  answer: AvailabilityAnswer;
  /** `row` for the bottom bar, `stack` for the desktop side panel. */
  layout: 'row' | 'stack';
}

export interface AvailabilityAnswerStatusProps {
  answer: AvailabilityAnswer;
}
