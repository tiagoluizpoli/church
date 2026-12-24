import type { CalendarDay, Instant } from '@lunalabs/time';
import type { UserId } from '../branded-ids/user-id';

/**
 * Who a waiting turn-off is for: `requested` by the Owner or an Admin, or
 * `automatic`, asked by Billing (spec #1552). The asker's id can't tell them
 * apart: it is cleared once that User is deleted.
 */
export type ModuleTurnOffKind = 'requested' | 'automatic';

/** A turn-off that waits for the month's end or a running time block. */
export interface ModuleTurnOff {
  kind: ModuleTurnOffKind;
  requestedAt: Instant;
  /** The earliest it applies: the month's end once the Module costs money. */
  appliesNotBefore: Instant;
  /**
   * The latest time it applies, set once by the first look that finds it due,
   * the cap counted from then; null until then.
   */
  latestAt: Instant | null;
  /** Null once that User is gone, and for an automatic one. */
  requestedById: UserId | null;
}

/** A Lock that waits for a running time block (spec #1552). */
export interface ModuleLockWait {
  requestedAt: Instant;
  /** Set with the request: asking it is the first look that finds it due. */
  latestAt: Instant;
}

/** The two warnings before an off Module's data is deleted (spec #1555). */
export type RetentionWarning = 'first' | 'last';

/**
 * What the retention job stored on a Module's record for one time off (spec
 * #1555, decision 2). Only the job writes it.
 */
export interface ModuleRetentionMarks {
  /** The `changedAt` these marks were stored for; any other means none were. */
  from: Instant | null;
  /** The deletion day by the period when the first warning was queued. */
  deletionOn: CalendarDay | null;
  firstQueuedAt: Instant | null;
  lastQueuedAt: Instant | null;
  /** When the Owner's bell of each warning was stored: it counts from then. */
  firstWarnedAt: Instant | null;
  lastWarnedAt: Instant | null;
}

/** One Module's state in one Church; no record reads as off. */
export interface ChurchModule {
  /** The prefix its permissions carry. */
  module: string;
  /** Locked reads as on everywhere but the gate, Notifications and the jobs. */
  isOn: boolean;
  /** When `isOn` last changed: while off, when it went off. */
  changedAt: Instant;
  /** Null unless a turn-off waits; only a Module that is on can have one. */
  turningOff: ModuleTurnOff | null;
  /** Read-only since then; only a Module that is on can be locked. */
  lockedSince: Instant | null;
  /** Null unless a Lock waits; only a Module that is on and unlocked has one. */
  lockWaiting: ModuleLockWait | null;
  /** When its data was deleted; later than `changedAt`: for this time off. */
  dataDeletedAt: Instant | null;
  retention: ModuleRetentionMarks;
}
