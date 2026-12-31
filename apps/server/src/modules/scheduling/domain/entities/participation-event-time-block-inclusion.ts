import type { MinistryParticipationId } from '../branded-ids/ministry-participation-id';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';

/**
 * A block of its Event that the participation's Ministry serves: a row of
 * Core's `actually_serves`, not stored by the participation (R3).
 */
export interface ParticipationEventTimeBlockInclusion {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  eventTimeBlockId: EventTimeBlockId;
}
