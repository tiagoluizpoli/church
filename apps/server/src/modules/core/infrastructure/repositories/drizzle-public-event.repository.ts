import {
  churchAddress,
  cycle,
  event,
  eventTimeBlock,
  eventTimeBlockMove,
} from '@church/db';
import { fromDate, toDate } from '@lunalabs/time';
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import type {
  ListPublicEventsInput,
  PublicEventRepository,
} from '../../domain/contracts/infrastructure/public-event.repository';
import type {
  PublicEvent,
  PublicEventPage,
} from '../../domain/entities/public-event';
import { isEventTimeBlockCancelled } from '../../domain/event-time-block-cancellation';
import { eventTimeBlockMovePath } from '../../domain/services/planning/event-time-block-move-path';
import type { EventTimeBlockMove } from '../../domain/services/planning/event-time-block-move-path.types';
import type { DrizzlePublicEventRepositoryInput } from './drizzle-public-event.repository.types';
import { withChurchIsolation } from './helpers';
import { shownEventTimeBlock } from './live-event-time-block';
import { resolvedPlace } from './time-block-place';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzlePublicEventRepository implements PublicEventRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzlePublicEventRepositoryInput) {
    this.db = db;
  }

  async listPublicEvents({
    churchId,
    now,
    limit,
    after,
  }: ListPublicEventsInput): Promise<PublicEventPage> {
    const nowDate = toDate({ instant: now });
    const firstStart = sql`min(${eventTimeBlock.startTime})`.mapWith(
      eventTimeBlock.startTime,
    );
    const allBlocksCancelled = sql`bool_and(${eventTimeBlock.status} = 'cancelled')`;
    // A Public Event's own rule (CONTEXT.md, EventTimeBlock): it shows as
    // cancelled when it, or every public block in it, is cancelled.
    const publicEventCancelled = sql`(${event.status} = 'cancelled' or ${allBlocksCancelled})`;
    // A cancelled item stays until its last start passes, others until the last end.
    const stillShown = sql`case when ${publicEventCancelled}
      then max(${eventTimeBlock.startTime}) > ${nowDate}
      else max(${eventTimeBlock.endTime}) > ${nowDate} end`;
    const afterCursor = after
      ? sql` and (${firstStart}, ${event.id}) > (${toDate({ instant: after.start })}, ${after.eventId}::uuid)`
      : sql``;

    const heads = await this.db
      .select({
        eventId: event.id,
        title: event.title,
        eventStatus: event.status,
        start: firstStart,
        allCancelled: allBlocksCancelled,
      })
      .from(eventTimeBlock)
      .innerJoin(event, eq(eventTimeBlock.eventId, event.id))
      .innerJoin(cycle, eq(event.cycleId, cycle.id))
      .where(
        and(
          withChurchIsolation({ table: event, churchId }),
          eq(cycle.hasBeenOpened, true),
          // A draft Event is never shown publicly.
          ne(event.status, 'draft'),
          eq(eventTimeBlock.isPublic, true),
          // What is hidden never counts, so it keeps no Event on view.
          shownEventTimeBlock(),
        ),
      )
      .groupBy(event.id, event.title, event.status)
      .having(sql`${stillShown}${afterCursor}`)
      .orderBy(asc(firstStart), asc(event.id))
      .limit(limit + 1);

    const page = heads.slice(0, limit);
    const eventIds = page.map((head) => head.eventId);
    if (eventIds.length === 0) return { items: [], nextCursor: null };

    const blocks = await this.db
      .select({
        id: eventTimeBlock.id,
        eventId: eventTimeBlock.eventId,
        label: eventTimeBlock.label,
        start: eventTimeBlock.startTime,
        end: eventTimeBlock.endTime,
        place: resolvedPlace(eventTimeBlock.place),
        status: eventTimeBlock.status,
      })
      .from(eventTimeBlock)
      .innerJoin(event, eq(eventTimeBlock.eventId, event.id))
      .leftJoin(
        churchAddress,
        eq(churchAddress.id, eventTimeBlock.placeAddressId),
      )
      .where(
        and(
          withChurchIsolation({ table: eventTimeBlock, churchId }),
          inArray(eventTimeBlock.eventId, eventIds),
          eq(eventTimeBlock.isPublic, true),
          shownEventTimeBlock(),
        ),
      )
      .orderBy(asc(eventTimeBlock.startTime), asc(eventTimeBlock.id));

    const moveRows = await this.db
      .select()
      .from(eventTimeBlockMove)
      .where(
        and(
          withChurchIsolation({ table: eventTimeBlockMove, churchId }),
          inArray(
            eventTimeBlockMove.eventTimeBlockId,
            blocks.map((block) => block.id),
          ),
        ),
      )
      .orderBy(asc(eventTimeBlockMove.movedAt), asc(eventTimeBlockMove.id));

    const movesByBlock = new Map<string, EventTimeBlockMove[]>();
    for (const row of moveRows) {
      const moves = movesByBlock.get(row.eventTimeBlockId) ?? [];
      moves.push({
        previousStart: fromDate({ date: row.previousStart }),
        previousEnd: fromDate({ date: row.previousEnd }),
        newStart: fromDate({ date: row.newStart }),
        newEnd: fromDate({ date: row.newEnd }),
      });
      movesByBlock.set(row.eventTimeBlockId, moves);
    }

    const items: PublicEvent[] = page.map((head) => {
      // The Public Event rule again, as publicEventCancelled reads it in SQL.
      const eventCancelled =
        head.eventStatus === 'cancelled' || head.allCancelled === true;
      return {
        eventId: head.eventId,
        title: head.title,
        cancelled: eventCancelled,
        start: fromDate({ date: head.start }),
        blocks: blocks
          .filter((block) => block.eventId === head.eventId)
          .map((block) => {
            const start = fromDate({ date: block.start });
            const end = fromDate({ date: block.end });
            return {
              label: block.label,
              start,
              end,
              place: block.place,
              cancelled: isEventTimeBlockCancelled({
                event: { status: head.eventStatus },
                eventTimeBlock: block,
              }),
              movePath: eventTimeBlockMovePath({
                currentStart: start,
                currentEnd: end,
                moves: movesByBlock.get(block.id) ?? [],
              }),
            };
          }),
      };
    });

    const last = items.at(-1);
    return {
      items,
      nextCursor:
        heads.length > limit && last
          ? { start: last.start, eventId: last.eventId }
          : null,
    };
  }
}
