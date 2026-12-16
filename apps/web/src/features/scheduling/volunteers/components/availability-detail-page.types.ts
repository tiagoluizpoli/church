import type { UseAvailabilityAnswerInput } from '@/features/scheduling/volunteers/hooks/use-availability-answer';

export interface AvailabilityDetailPageProps {
  checkId: string;
  onAnswered: () => void | Promise<void>;
}

export interface AvailabilityAnswerViewProps
  extends UseAvailabilityAnswerInput {
  /** From lg up the answer sits in a side panel beside the days; below it, a bottom bar. */
  wide: boolean;
}
