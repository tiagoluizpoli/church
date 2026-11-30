import type { ScheduleScope } from '@/features/scheduling/components/availability-status-section.types';

export interface CycleBuilderAnswersProps extends ScheduleScope {
  /** Availability has been asked for at least one Event of the Schedule. */
  asked: boolean;
  /** Published or past: the answers are a record, with no reminder or deadline. */
  readOnly: boolean;
  /** True below `lg`: touch-sized buttons with short labels. */
  compact: boolean;
}
