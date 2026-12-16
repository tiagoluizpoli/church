import type {
  ChurchId,
  EventTimeBlockId,
  MinistryParticipationId,
} from '../branded-ids';

/**
 * A block of its Event that the participation's Ministry serves: a row of
 * Core's `actually_serves`, not stored by the participation (R3).
 */
export interface ParticipationEventTimeBlockInclusion {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  eventTimeBlockId: EventTimeBlockId;
}
