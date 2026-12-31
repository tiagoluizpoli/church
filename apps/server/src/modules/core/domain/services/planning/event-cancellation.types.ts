import type { Instant } from '@lunalabs/time';
import type { EventId } from '../../branded-ids/event-id';
import type { EventTimeBlockId } from '../../branded-ids/event-time-block-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { Event } from '../../entities/event';
import type { EventTimeBlock } from '../../entities/event-time-block';
import type { MoveScope } from './event-move.types';

/**
 * What a cancellation ends: the whole Event or one EventTimeBlock. The same
 * two scopes move uses, so preview, confirm and both routes share one shape.
 */
export type CancellationScope = MoveScope;

/** The bounds and EventTimeBlocks a cancellation covers. */
export interface ResolvedCancellationScope {
  start: Instant;
  end: Instant;
  /** The active blocks in scope: every one for an Event, the one block otherwise. */
  eventTimeBlockIds: EventTimeBlockId[];
}

export interface ResolveCancellationScopeInput {
  scope: CancellationScope;
  /** A scheduled Event of an Open Cycle; the caller checks those states. */
  event: Event;
  /** Every EventTimeBlock of the Event. */
  eventTimeBlocks: EventTimeBlock[];
  now: Instant;
}

export interface CancellationMinistryImpact {
  ministryId: MinistryId;
  ministryName: string;
  /** Distinct published Volunteers of this Ministry told now; may be 0. */
  volunteerCount: number;
}

/** What a cancellation affects; preview and confirm both return it. */
export interface CancellationImpact {
  scope: CancellationScope;
  eventId: EventId;
  eventTitle: string;
  /** The selected scope's own bounds. */
  start: Instant;
  end: Instant;
  /** Distinct published Volunteers told now (the N9 recipients). */
  volunteerCount: number;
  /** Ministries those Volunteers span (rows with a non-zero count). */
  ministryCount: number;
  /** One row per participating Ministry, the N10 lines. */
  ministries: CancellationMinistryImpact[];
  openSwapRequestCount: number;
  /** People were assigned through a Module that is off, so nobody is told; always false while it is on. */
  peopleAssignedNotTold: boolean;
}

/** A Module's part of what a cancellation affects: who it tells and closes. */
export type EventCancellationImpact = Pick<
  CancellationImpact,
  'volunteerCount' | 'ministryCount' | 'ministries' | 'openSwapRequestCount'
>;
