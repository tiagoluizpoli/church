import { actuallyServes, cycle, event } from '@church/db';
import { toDate } from '@lunalabs/time';
import { and, eq, gt, ne, type SQL } from 'drizzle-orm';
import { withChurchIsolation } from './helpers';
import { liveEventTimeBlock } from './live-event-time-block';
import type { WorkUnderWayInput } from './work-under-way.types';

/**
 * The query condition for a Ministry's work under way, over `actuallyServes`
 * joined to its EventTimeBlock, Event and Cycle. Only serving counts (decision
 * 1, #1596): a "Não serve" Ministry serves no live block (a cancelled Event or
 * block serves nobody), and a Draft Cycle is not under way. Event end decides
 * the rest, so a stale-status Event still counts. Archiving and Scheduling's
 * serving state share it (#1546).
 */
export function workUnderWay({
  churchId,
  ministryId,
  now,
}: WorkUnderWayInput): SQL {
  return and(
    eq(actuallyServes.ministryId, ministryId),
    withChurchIsolation({ table: actuallyServes, churchId }),
    gt(event.end, toDate({ instant: now })),
    ne(cycle.state, 'draft'),
    liveEventTimeBlock(),
  ) as SQL;
}
