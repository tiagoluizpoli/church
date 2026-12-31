import type { ListSchedules200SchedulesItem } from '@/infrastructure/api/churchAPI.schemas';

export interface ScheduleRowsProps {
  schedules: ListSchedules200SchedulesItem[];
  /** Home: name what is outstanding (unanswered, unfilled) instead of the bare stage. */
  showOutstanding?: boolean;
}

export interface StageLabelInput {
  row: ListSchedules200SchedulesItem;
  showOutstanding: boolean;
}

export interface ScheduleStageLabelInput {
  stage: ListSchedules200SchedulesItem['stage'];
}
