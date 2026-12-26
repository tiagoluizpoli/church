import type { Instant } from '@lunalabs/time';

// --- Hard Constraint Reason Codes ---
export type HardConstraintReason =
  | 'INVALID_MOVE_TARGET'
  | 'NOT_QUALIFIED'
  | 'NOT_IN_MINISTRY'
  | 'EVENT_IN_PAST'
  | 'DUPLICATE_ASSIGNMENT';

// --- Soft Conflict Issue Types ---
export type SoftConflictType = 'UNAVAILABLE' | 'DOUBLE_BOOKED';

// --- Conflict Issue (single detected soft conflict) ---
export type ConflictIssue = SoftConflictIssue | WrapUpConflictIssue;

export type SoftConflictIssue = {
  type: SoftConflictType;
  details: string;
  conflictingId?: string;
  metadata?: {
    serviceCount?: number;
    fairnessThreshold?: number;
  };
};

/** Someone assigned into a Ministry's Wrap-up window: the text needs these two. */
export type WrapUpConflictIssue = {
  type: 'WRAP_UP';
  details: string;
  ministryName: string;
  until: Instant;
};
