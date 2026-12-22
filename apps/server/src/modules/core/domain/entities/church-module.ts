import type { Instant } from '@lunalabs/time';
import type { UserId } from '../branded-ids/user-id';

/** A turn-off that waits for the month's end or a running time block. */
export interface ModuleTurnOff {
  requestedAt: Instant;
  /** The earliest it applies: the month's end once the Module costs money. */
  appliesNotBefore: Instant;
  /** The latest time it applies, fixed when it was asked for. */
  latestAt: Instant;
  /** Null once that User is gone. */
  requestedById: UserId | null;
}

/** One Module's state in one Church; no record reads as off. */
export interface ChurchModule {
  /** The prefix its permissions carry. */
  module: string;
  isOn: boolean;
  /** Null unless a turn-off waits; only a Module that is on can have one. */
  turningOff: ModuleTurnOff | null;
}
