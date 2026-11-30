import type { ReactNode } from 'react';

export interface ScheduleScope {
  cycleId: string;
  ministryId: string;
}

export interface AvailabilityStatusSectionProps extends ScheduleScope {
  readOnly?: boolean;
  compact?: boolean;
  headerSummary?: boolean;
  /** Page actions at the end of the bar: right of it on wide containers,
   * under it on narrow ones. */
  trailing?: ReactNode;
}

export interface AnswerDetailsChipProps {
  name: string;
  details: string;
  children: ReactNode;
}

export interface RosterSearchProps {
  committed: string;
  onCommit: (search: string) => void;
}
