import type { Instant } from '@lunalabs/time';
import type { EventTimeBlockId } from '../../branded-ids/event-time-block-id';
import type { Cycle } from '../../entities/cycle';
import type { Event } from '../../entities/event';
import type { EventTimeBlock } from '../../entities/event-time-block';

/**
 * What a move shifts: the whole Event (every active EventTimeBlock) or one
 * EventTimeBlock. Move preview and confirm, for Event and EventTimeBlock,
 * share this one proposal and clash computation.
 */
export type MoveScope =
  | { kind: 'event' }
  | { kind: 'eventTimeBlock'; eventTimeBlockId: EventTimeBlockId };

export interface InstantBounds {
  start: Instant;
  end: Instant;
}

export interface ProposedBlockBounds {
  eventTimeBlockId: EventTimeBlockId;
  label: string | undefined;
  /** True when the block (and its Shifts) shift by `deltaMs`. */
  moved: boolean;
  previous: InstantBounds;
  proposed: InstantBounds;
}

export interface MoveProposal {
  scope: MoveScope;
  /** The one delta applied to the scope's blocks and their Shifts. */
  deltaMs: number;
  previousEvent: InstantBounds;
  proposedEvent: InstantBounds;
  eventTimeBlocks: ProposedBlockBounds[];
}

export interface ProposeMoveInput {
  scope: MoveScope;
  event: Event;
  /** Every EventTimeBlock of the Event. */
  eventTimeBlocks: EventTimeBlock[];
  /** The requested start of the scope. */
  start: Instant;
  now: Instant;
  cycle: Cycle;
  /** The Church Timezone that reads the Event's start CalendarDay. */
  timeZone: string;
}

export interface InstantPair {
  left: Instant;
  right: Instant;
}

export interface ShiftInput {
  instant: Instant;
}

export interface BoundsPair {
  left: InstantBounds;
  right: InstantBounds;
}
