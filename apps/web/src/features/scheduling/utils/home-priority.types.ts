export interface PriorityCheck {
  id: string;
  ministryName: string;
  cycleName: string;
  answerBy?: string | null;
}

export interface PriorityFocus {
  cycleId: string;
  name: string;
  ministries: {
    ministryId: string;
    name: string;
    needed: number;
    filled: number;
  }[];
}

/** The caller's own availability request that is due first. */
export type CheckPriority = {
  kind: 'check-overdue' | 'check-pending';
  check: PriorityCheck;
};

/** What the focus Cycle needs from its leaders. */
export type FocusPriority =
  | {
      kind: 'coverage-gap';
      ministryId: string;
      ministryName: string;
      cycleId: string;
      cycleName: string;
      open: number;
      filled: number;
      needed: number;
    }
  | {
      kind: 'swap-requests';
      ministryId: string;
      ministryName: string;
      cycleId: string;
      /** Open requests of that Schedule. */
      count: number;
      /** When the first of those Shifts starts. */
      shiftStart: string;
    }
  | {
      kind: 'unanswered';
      cycleName: string;
      count: number;
      asked: number;
      answered: number;
    };

export type SchedulingPriority = CheckPriority | FocusPriority;

export interface CheckPrioritiesInput {
  /** The Church's today, `YYYY-MM-DD`. */
  churchDay: string;
  /** The caller's unanswered availability checks, in server order. */
  checks?: PriorityCheck[];
}

export interface FocusPrioritiesInput {
  focus?: PriorityFocus | null;
  focusAvailability?: { asked: number; answered: number };
  /** The Schedule holding the soonest open Swap request the caller reaches. */
  firstSwapRequest?: Omit<
    Extract<FocusPriority, { kind: 'swap-requests' }>,
    'kind'
  >;
}

export interface PriorityCheckCardProps {
  check: PriorityCheck;
  overdue: boolean;
}

export interface FocusPrioritySpotlightProps {
  priority: FocusPriority;
}

export interface FocusContentInput extends FocusPrioritySpotlightProps {
  timeZone: string;
}

export interface SwapDayInput {
  shiftStart: string;
  timeZone: string;
}

export interface ShareInput {
  part: number;
  whole: number;
}
