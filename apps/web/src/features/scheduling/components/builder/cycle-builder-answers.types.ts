import type { ScheduleScope } from '@/features/scheduling/components/availability-status-section.types';

export interface AnswersViewInput extends ScheduleScope {
  /** Availability has been asked for at least one Event of the Schedule. */
  asked: boolean;
}

export interface CycleBuilderAnswersMeterProps extends AnswersViewInput {
  /** Published or past: the answers are a record, with no deadline. */
  readOnly: boolean;
}

export interface CycleBuilderAnswersActionsProps
  extends CycleBuilderAnswersMeterProps {
  /** True below `lg`: touch-sized buttons with short labels. */
  compact: boolean;
  /** Remind may still go out: not a past Cycle, published or not. */
  remindable: boolean;
}
