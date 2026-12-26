import {
  actuallyServes,
  eventTimeBlock,
  ministryParticipation,
} from '@church/db';
import { and, eq, type SQL } from 'drizzle-orm';

/**
 * The join from a MinistryParticipation to the blocks its Ministry serves:
 * `actually_serves` on the Ministry, then the served `event_time_block` of the
 * participation's own Event. The query uses the three tables under their own
 * names.
 */
export function actuallyServesOfParticipation(): SQL {
  return eq(actuallyServes.ministryId, ministryParticipation.ministryId);
}

/** The second half of that join: the served block, on the participation's Event. */
export function eventTimeBlockServedByParticipation(): SQL {
  return and(
    eq(eventTimeBlock.id, actuallyServes.eventTimeBlockId),
    eq(eventTimeBlock.eventId, ministryParticipation.eventId),
  ) as SQL;
}
