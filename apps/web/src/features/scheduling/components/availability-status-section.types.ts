import type { ReactNode } from 'react';

export interface ScheduleScope {
  cycleId: string;
  ministryId: string;
}

export interface AvailabilityStatusSectionProps extends ScheduleScope {
  readOnly?: boolean;
  /** In its sheet the roster is the content: always shown, without its toggle. */
  rosterAlwaysOpen?: boolean;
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
