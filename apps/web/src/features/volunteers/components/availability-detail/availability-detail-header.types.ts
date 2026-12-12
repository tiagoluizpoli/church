import type { AvailabilityAnswer } from '@/features/volunteers/hooks/use-availability-answer';

export interface AvailabilityDetailHeaderProps {
  answer: AvailabilityAnswer;
}

/** Where the cycle stands; the server counts the days, the live toggles fill in "available". */
export interface AvailabilityCountersProps {
  answer: AvailabilityAnswer;
}
