import { event, eventTimeBlock, eventTimeBlockMove } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { compareInstants, fromDate, nowAsDate, toDate } from '@lunalabs/time';
import { and, asc, eq, getTableColumns, inArray, sql } from 'drizzle-orm';
import type { EventTimeBlockId } from '../../domain/branded-ids/event-time-block-id';
import type {
  CancelEventTimeBlockInput,
  CreatePlanningEventInput,
  CreatePlanningEventTimeBlockInput,
  DeletePlanningEventInput,
  GetPlanningEventInput,
  HiddenEventScopes,
  ListCycleEventsInput,
  ListHiddenEventScopesInput,
  MoveEventTimeBlocksInput,
  PlanningEventRepository,
  RetimeEventTimeBlocksInput,
  UpdatePlanningEventInput,
} from '../../domain/contracts/infrastructure/planning-event.repository';
import type {
  Event,
  EventWithEventTimeBlocks,
} from '../../domain/entities/event';
import { mapEvent } from '../mappers/event.mapper';
import { mapEventTimeBlock } from '../mappers/event-time-block.mapper';
import type { DrizzlePlanningEventRepositoryInput } from './drizzle-planning-event.repository.types';
import {
  assertPlaceAddresses,
  getClient,
  isValidUuid,
  nameOrder,
  withChurchIsolation,
} from './helpers';
import { shownEventTimeBlock } from './live-event-time-block';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzlePlanningEventRepository implements PlanningEventRepository {
  constructor({ db }: DrizzlePlanningEventRepositoryInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  async createEvent(input: CreatePlanningEventInput): Promise<Event> {
    const db = getClient({ db: this.db, tx: input.tx });
    const [row] = await db
      .insert(event)
      .values({
        churchId: input.churchId,
        cycleId: input.cycleId,
        sourceTemplateId: input.sourceTemplateId ?? null,
        title: input.title,
        description: input.description ?? null,
        location: input.location ?? null,
        start: input.start,
        end: input.end,
        status: input.status,
      })
      .returning();

    if (!row) {
      throw new Error('Planning event insert failed');
    }

    return mapEvent(row);
  }

  async updateEvent(input: UpdatePlanningEventInput): Promise<Event> {
    const db = getClient({ db: this.db, tx: input.tx });
    const [row] = await db
      .update(event)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined
          ? { description: input.description ?? null }
          : {}),
        ...(input.location !== undefined
          ? { location: input.location ?? null }
          : {}),
        ...(input.start !== undefined ? { start: input.start } : {}),
        ...(input.end !== undefined ? { end: input.end } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.isHidden !== undefined ? { isHidden: input.isHidden } : {}),
        updatedAt: nowAsDate(),
      })
      .where(
        and(
          eq(event.id, input.eventId),
          withChurchIsolation({ table: event, churchId: input.churchId }),
        ),
      )
      .returning();

    if (!row) {
      throw new NotFoundError(`Event not found: ${input.eventId}`);
    }

    return mapEvent(row);
  }

  async listHiddenScopes({
    churchId,
    eventIds,
    eventTimeBlockIds,
  }: ListHiddenEventScopesInput): Promise<HiddenEventScopes> {
    const [events, blocks] = await Promise.all([
      // list-order: hidden event ids, checked by membership; order unused
      this.db
        .select({ id: event.id })
        .from(event)
        .where(
          and(
            eq(event.churchId, churchId),
            eq(event.isHidden, true),
            inArray(event.id, eventIds),
          ),
        ),
      // list-order: hidden block ids, checked by membership; order unused
      this.db
        .select({ id: eventTimeBlock.id })
        .from(eventTimeBlock)
        .where(
          and(
            eq(eventTimeBlock.churchId, churchId),
            eq(eventTimeBlock.isHidden, true),
            inArray(eventTimeBlock.id, eventTimeBlockIds),
          ),
        ),
    ]);
    return {
      eventIds: events.map(({ id }) => id),
      eventTimeBlockIds: blocks.map(({ id }) => id),
    };
  }

  async deleteEvent(input: DeletePlanningEventInput): Promise<void> {
    if (!isValidUuid(input.eventId)) {
      throw new NotFoundError(`Event not found: ${input.eventId}`);
    }

    const db = getClient({ db: this.db, tx: input.tx });
    const [row] = await db
      .delete(event)
      .where(
        and(
          eq(event.id, input.eventId),
          withChurchIsolation({ table: event, churchId: input.churchId }),
        ),
      )
      .returning();

    if (!row) {
      throw new NotFoundError(`Event not found: ${input.eventId}`);
    }
  }

  async getEvent(input: GetPlanningEventInput): Promise<Event> {
    if (!isValidUuid(input.eventId)) {
      throw new NotFoundError(`Event not found: ${input.eventId}`);
    }

    const db = getClient({ db: this.db, tx: input.tx });
    // list-order: one event by primary key
    const [row] = await db
      .select()
      .from(event)
      .where(
        and(
          eq(event.id, input.eventId),
          withChurchIsolation({ table: event, churchId: input.churchId }),
        ),
      );

    if (!row) {
      throw new NotFoundError(`Event not found: ${input.eventId}`);
    }

    return mapEvent(row);
  }

  async listCycleEvents(
    input: ListCycleEventsInput,
  ): Promise<EventWithEventTimeBlocks[]> {
    const db = getClient({ db: this.db, tx: input.tx });
    const eventRows = await db
      .select()
      .from(event)
      .where(
        and(
          eq(event.cycleId, input.cycleId),
          withChurchIsolation({ table: event, churchId: input.churchId }),
          input.shownOnly ? eq(event.isHidden, false) : undefined,
        ),
      )
      .orderBy(
        asc(event.start),
        asc(event.end),
        asc(nameOrder({ name: event.title })),
        asc(event.id),
      );

    if (eventRows.length === 0) return [];
    // One query for every block (#1487 P12).
    const eventTimeBlockRows = await db
      .select(getTableColumns(eventTimeBlock))
      .from(eventTimeBlock)
      .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
      .where(
        and(
          inArray(
            eventTimeBlock.eventId,
            eventRows.map((row) => row.id),
          ),
          withChurchIsolation({
            table: eventTimeBlock,
            churchId: input.churchId,
          }),
          input.shownOnly ? shownEventTimeBlock() : undefined,
        ),
      )
      .orderBy(
        asc(eventTimeBlock.startTime),
        asc(eventTimeBlock.endTime),
        asc(eventTimeBlock.id),
      );
    const blocks = eventTimeBlockRows.map((row) => mapEventTimeBlock({ row }));
    return eventRows.map((eventRow) => ({
      event: mapEvent(eventRow),
      eventTimeBlocks: blocks.filter((block) => block.eventId === eventRow.id),
    }));
  }

  async createEventTimeBlock(
    input: CreatePlanningEventTimeBlockInput,
  ): Promise<EventTimeBlockId> {
    const db = getClient({ db: this.db, tx: input.tx });
    await assertPlaceAddresses({
      db,
      churchId: input.churchId,
      addressIds: [input.placeAddressId],
    });
    const [eventTimeBlockRow] = await db
      .insert(eventTimeBlock)
      .values({
        churchId: input.churchId,
        eventId: input.eventId,
        sourceTemplateTimeBlockId: input.sourceTemplateTimeBlockId ?? null,
        startTime: input.startTime,
        endTime: input.endTime,
        label: input.label ?? null,
        isPublic: input.isPublic ?? false,
        place: input.place ?? null,
        placeAddressId: input.placeAddressId ?? null,
      })
      .returning();

    if (!eventTimeBlockRow) {
      throw new Error('Planning event time block insert failed');
    }

    return eventTimeBlockRow.id as EventTimeBlockId;
  }

  async moveEventTimeBlocks({
    churchId,
    eventTimeBlockIds,
    deltaMs,
    tx,
  }: MoveEventTimeBlocksInput): Promise<void> {
    if (eventTimeBlockIds.length === 0) return;
    const client = getClient({ db: this.db, tx });
    const delta = sql`(${deltaMs} * interval '1 millisecond')`;
    // Same transaction as the update below, so the record cannot drift.
    await client.insert(eventTimeBlockMove).select(
      client
        .select({
          id: sql<string>`gen_random_uuid()`.as('id'),
          churchId: eventTimeBlock.churchId,
          eventTimeBlockId: eventTimeBlock.id,
          previousStart: eventTimeBlock.startTime,
          previousEnd: eventTimeBlock.endTime,
          newStart: sql<Date>`${eventTimeBlock.startTime} + ${delta}`.as(
            'new_start',
          ),
          newEnd: sql<Date>`${eventTimeBlock.endTime} + ${delta}`.as('new_end'),
          movedAt: sql<Date>`now()`.as('moved_at'),
        })
        .from(eventTimeBlock)
        .where(
          and(
            withChurchIsolation({ table: eventTimeBlock, churchId }),
            inArray(eventTimeBlock.id, eventTimeBlockIds),
          ),
        ),
    );
    await client
      .update(eventTimeBlock)
      .set({
        startTime: sql`${eventTimeBlock.startTime} + ${delta}`,
        endTime: sql`${eventTimeBlock.endTime} + ${delta}`,
      })
      .where(
        and(
          withChurchIsolation({ table: eventTimeBlock, churchId }),
          inArray(eventTimeBlock.id, eventTimeBlockIds),
        ),
      );
  }

  async retimeEventTimeBlocks({
    churchId,
    eventTimeBlocks,
    tx,
  }: RetimeEventTimeBlocksInput): Promise<void> {
    const client = getClient({ db: this.db, tx });
    for (const { eventTimeBlockId, label, start, end } of eventTimeBlocks) {
      const isolated = and(
        withChurchIsolation({ table: eventTimeBlock, churchId }),
        eq(eventTimeBlock.id, eventTimeBlockId),
      );
      // list-order: one block by primary key
      const [stored] = await client
        .select({
          start: eventTimeBlock.startTime,
          end: eventTimeBlock.endTime,
        })
        .from(eventTimeBlock)
        .where(isolated);
      if (!stored)
        throw new NotFoundError(
          `EventTimeBlock not found: ${eventTimeBlockId}`,
        );
      const startTime = toDate({ instant: start });
      const endTime = toDate({ instant: end });
      if (
        compareInstants({
          left: fromDate({ date: stored.start }),
          right: start,
        }) !== 0 ||
        compareInstants({
          left: fromDate({ date: stored.end }),
          right: end,
        }) !== 0
      ) {
        await client.insert(eventTimeBlockMove).values({
          churchId,
          eventTimeBlockId,
          previousStart: stored.start,
          previousEnd: stored.end,
          newStart: startTime,
          newEnd: endTime,
        });
      }
      await client
        .update(eventTimeBlock)
        .set({ label, startTime, endTime })
        .where(isolated);
    }
  }

  async cancelEventTimeBlock({
    churchId,
    eventTimeBlockId,
    isHidden = false,
    tx,
  }: CancelEventTimeBlockInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(eventTimeBlock)
      .set({ status: 'cancelled', isHidden })
      .where(
        and(
          withChurchIsolation({ table: eventTimeBlock, churchId }),
          eq(eventTimeBlock.id, eventTimeBlockId),
        ),
      );
  }
}
