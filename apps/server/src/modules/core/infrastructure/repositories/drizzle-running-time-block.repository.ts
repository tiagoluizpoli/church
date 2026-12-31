import { actuallyServes, event, eventTimeBlock, ministry } from '@church/db';
import { fromDate, toDate } from '@lunalabs/time';
import { and, asc, eq, gt, lte } from 'drizzle-orm';
import { MinistryId } from '../../domain/branded-ids/ministry-id';
import type {
  ListChurchMinistryIdsInput,
  ListTimeBlocksAroundInput,
  RunningTimeBlockRepository,
} from '../../domain/contracts/infrastructure/running-time-block.repository';
import type { ServedTimeBlock } from '../../domain/services/planning/running-time-block.types';
import type { DrizzleRunningTimeBlockRepositoryInput } from './drizzle-running-time-block.repository.types';
import { getClient, withChurchIsolation } from './helpers';
import { liveEventTimeBlock } from './live-event-time-block';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleRunningTimeBlockRepository
  implements RunningTimeBlockRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleRunningTimeBlockRepositoryInput) {
    this.db = db;
  }

  async listMinistryIds({
    churchId,
    tx,
  }: ListChurchMinistryIdsInput): Promise<MinistryId[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({ id: ministry.id })
      .from(ministry)
      .where(withChurchIsolation({ table: ministry, churchId }))
      .orderBy(asc(ministry.id));
    return rows.map(({ id }) => MinistryId.from(id));
  }

  async listAround({
    churchId,
    startedBy,
    endedAfter,
    tx,
  }: ListTimeBlocksAroundInput): Promise<ServedTimeBlock[]> {
    // list-order: rows read into a Map
    const rows = await getClient({ db: this.db, tx })
      .select({
        id: eventTimeBlock.id,
        startTime: eventTimeBlock.startTime,
        endTime: eventTimeBlock.endTime,
        ministryId: actuallyServes.ministryId,
      })
      .from(event)
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.eventId, event.id))
      .leftJoin(
        actuallyServes,
        eq(actuallyServes.eventTimeBlockId, eventTimeBlock.id),
      )
      .where(
        and(
          withChurchIsolation({ table: event, churchId }),
          liveEventTimeBlock(),
          lte(eventTimeBlock.startTime, toDate({ instant: startedBy })),
          gt(eventTimeBlock.endTime, toDate({ instant: endedAfter })),
        ),
      );
    const blocks = new Map<string, ServedTimeBlock>();
    for (const { id, startTime, endTime, ministryId } of rows) {
      const block = blocks.get(id) ?? {
        startTime: fromDate({ date: startTime }),
        endTime: fromDate({ date: endTime }),
        ministryIds: [],
      };
      if (ministryId) block.ministryIds.push(MinistryId.from(ministryId));
      blocks.set(id, block);
    }
    return [...blocks.values()];
  }
}
