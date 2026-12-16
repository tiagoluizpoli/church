import type { ChurchId } from '../branded-ids/church-id';
import type { EventTimeBlockId } from '../branded-ids/event-time-block-id';
import type { MinistryParticipationId } from '../branded-ids/ministry-participation-id';

/**
 * A block of its Event that the participation's Ministry serves: a row of
 * Core's `actually_serves`, not stored by the participation (R3).
 */
export interface ParticipationEventTimeBlockInclusion {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  eventTimeBlockId: EventTimeBlockId;
}
