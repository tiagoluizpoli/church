import type { Instant } from '@lunalabs/time';
import type { CycleBuilderShiftSummary } from '../hooks/use-cycle-builder';

/** Whether a leader can act on a Shift or ShiftRequirement now, or why not.
 * When several reasons hold, the first of cancelled, started, full and no role
 * holder is the one given. */
export type ShiftVerdict =
  | 'actionable'
  | 'cancelled'
  | 'started'
  | 'full'
  | 'no_role_holder';

export interface VerdictRequirement {
  roleId: string;
  /** Fewer active Assignments than people needed. */
  hasRoom: boolean;
}

export interface ShiftVerdictInput {
  shift: Pick<
    CycleBuilderShiftSummary,
    'cancelled' | 'startTime' | 'eligibleVolunteers'
  >;
  currentInstant: Instant;
  /** Omit to ask about the Shift as a whole. */
  requirement?: VerdictRequirement;
}

export interface VerdictInput {
  verdict: ShiftVerdict;
}

export interface LacksRoleHolderInput {
  eligibleVolunteers: CycleBuilderShiftSummary['eligibleVolunteers'];
  roleId: string;
}

export interface CountedEventTimeBlock {
  included: boolean;
  cancelled: boolean;
}
