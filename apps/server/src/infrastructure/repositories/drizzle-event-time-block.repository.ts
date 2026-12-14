import {
  assignment,
  eventTimeBlock,
  ministryParticipation,
  shift,
} from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { and, asc, count, eq, gt, inArray, lt, ne } from 'drizzle-orm';
import type {
  CountActiveAssignmentsInput,
  CreateEventTimeBlockRepositoryInput,
  EventTimeBlockRepository,
  EventTimeBlocksByEventInput,
  FindOverlappingEventTimeBlocksInput,
  GetEventTimeBlockInput,
  UpdateEventTimeBlockRepositoryInput,
} from '../../domain/contracts/infrastructure/event-time-block.repository';
import type { EventTimeBlock } from '../../domain/entities/event-time-block';
import { mapEventTimeBlock } from '../mappers/event-time-block.mapper';
import type { AnyDrizzleDb } from './drizzle-db.types';
import type {
  DrizzleEventTimeBlockRepositoryInput,
  FetchWithRequirementsInput,
} from './drizzle-event-time-block.repository.types';
import { withRequirements } from './event-time-block-requirements';
import {
  assertPlaceAddresses,
  getClient,
  isValidUuid,
  withChurchIsolation,
} from './helpers';

export class DrizzleEventTimeBlockRepository
  implements EventTimeBlockRepository
{
  constructor({ db }: DrizzleEventTimeBlockRepositoryInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  /** One block with its requirements, through the batched read. */
  private async fetchWithRequirements({
    db,
    eventTimeBlockRow,
  }: FetchWithRequirementsInput): Promise<EventTimeBlock> {
    const [block] = await withRequirements({ db, rows: [eventTimeBlockRow] });
    return block ?? mapEventTimeBlock({ row: eventTimeBlockRow });
  }

  async getById({
    churchId,
    eventTimeBlockId,
    tx,
  }: GetEventTimeBlockInput): Promise<EventTimeBlock> {
    if (!isValidUuid(eventTimeBlockId)) {
      throw new NotFoundError(`EventTimeBlock not found: ${eventTimeBlockId}`);
    }
    const db = getClient({ db: this.db, tx });
    // list-order: one block by primary key
    const [row] = await db
      .select()
      .from(eventTimeBlock)
      .where(
        and(
          eq(eventTimeBlock.id, eventTimeBlockId),
          withChurchIsolation({ table: eventTimeBlock, churchId }),
        ),
      );
    if (!row)
      throw new NotFoundError(`EventTimeBlock not found: ${eventTimeBlockId}`);
    return this.fetchWithRequirements({ db, eventTimeBlockRow: row });
  }

  async listByEvent({
    churchId,
    eventId,
    tx,
  }: EventTimeBlocksByEventInput): Promise<EventTimeBlock[]> {
    const db = getClient({ db: this.db, tx });
    const rows = await db
      .select()
      .from(eventTimeBlock)
      .where(
        and(
          eq(eventTimeBlock.eventId, eventId),
          withChurchIsolation({ table: eventTimeBlock, churchId }),
        ),
      )
      .orderBy(asc(eventTimeBlock.startTime), asc(eventTimeBlock.id));
    return withRequirements({ db, rows });
  }

  async create({
    churchId,
    input,
    tx,
  }: CreateEventTimeBlockRepositoryInput): Promise<EventTimeBlock> {
    const db = getClient({ db: this.db, tx });
    const [row] = await db
      .insert(eventTimeBlock)
      .values({
        churchId,
        eventId: input.eventId,
        startTime: input.startTime,
        endTime: input.endTime,
        label: input.label ?? null,
      })
      .returning();
    if (!row) throw new Error('EventTimeBlock insert failed');
    // list-order: one shift inserted per participation; order unused
    const participations = await db
      .select()
      .from(ministryParticipation)
      .where(
        and(
          eq(ministryParticipation.eventId, input.eventId),
          withChurchIsolation({ table: ministryParticipation, churchId }),
        ),
      );
    if (participations.length) {
      await db.insert(shift).values(
        participations.map((participation) => ({
          churchId,
          participationId: participation.id,
          eventTimeBlockId: row.id,
          startTime: row.startTime,
          endTime: row.endTime,
          label: row.label,
        })),
      );
    }
    return mapEventTimeBlock({ row, requirements: [] });
  }

  async update({
    churchId,
    eventTimeBlockId,
    input,
    tx,
  }: UpdateEventTimeBlockRepositoryInput): Promise<EventTimeBlock> {
    const db = getClient({ db: this.db, tx });
    await assertPlaceAddresses({
      db,
      churchId,
      addressIds: [input.placeAddressId],
    });
    const [row] = await db
      .update(eventTimeBlock)
      .set({
        ...(input.startTime !== undefined
          ? { startTime: input.startTime }
          : {}),
        ...(input.endTime !== undefined ? { endTime: input.endTime } : {}),
        ...(input.label !== undefined ? { label: input.label ?? null } : {}),
        ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
        ...(input.place !== undefined ? { place: input.place } : {}),
        ...(input.placeAddressId !== undefined
          ? { placeAddressId: input.placeAddressId }
          : {}),
        ...(input.isHidden !== undefined ? { isHidden: input.isHidden } : {}),
      })
      .where(
        and(
          eq(eventTimeBlock.id, eventTimeBlockId),
          withChurchIsolation({ table: eventTimeBlock, churchId }),
        ),
      )
      .returning();
    if (!row)
      throw new NotFoundError(`EventTimeBlock not found: ${eventTimeBlockId}`);
    return this.fetchWithRequirements({ db, eventTimeBlockRow: row });
  }

  async deleteById({
    churchId,
    eventTimeBlockId,
    tx,
  }: GetEventTimeBlockInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .delete(eventTimeBlock)
      .where(
        and(
          eq(eventTimeBlock.id, eventTimeBlockId),
          withChurchIsolation({ table: eventTimeBlock, churchId }),
        ),
      );
  }

  async findOverlapping({
    churchId,
    eventId,
    startTime,
    endTime,
    excludeEventTimeBlockId,
    tx,
  }: FindOverlappingEventTimeBlocksInput): Promise<EventTimeBlock[]> {
    const db = getClient({ db: this.db, tx });
    const conditions = [
      withChurchIsolation({ table: eventTimeBlock, churchId }),
      eq(eventTimeBlock.eventId, eventId),
      // overlap: existing.start < new.end AND existing.end > new.start
      lt(eventTimeBlock.startTime, endTime),
      gt(eventTimeBlock.endTime, startTime),
    ];
    if (excludeEventTimeBlockId)
      conditions.push(ne(eventTimeBlock.id, excludeEventTimeBlockId));
    const rows = await db
      .select()
      .from(eventTimeBlock)
      .where(and(...conditions))
      .orderBy(asc(eventTimeBlock.startTime), asc(eventTimeBlock.id));
    return rows.map((r) => mapEventTimeBlock({ row: r, requirements: [] }));
  }

  async deleteByEvent({
    churchId,
    eventId,
    tx,
  }: EventTimeBlocksByEventInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .delete(eventTimeBlock)
      .where(
        and(
          eq(eventTimeBlock.eventId, eventId),
          withChurchIsolation({ table: eventTimeBlock, churchId }),
        ),
      );
  }

  async countActiveAssignments({
    churchId,
    eventTimeBlockId,
    roleId,
    tx,
  }: CountActiveAssignmentsInput): Promise<number> {
    const db = getClient({ db: this.db, tx });
    const [result] = await db
      .select({ cnt: count() })
      .from(assignment)
      .innerJoin(shift, eq(assignment.shiftId, shift.id))
      .where(
        and(
          withChurchIsolation({ table: assignment, churchId }),
          eq(shift.eventTimeBlockId, eventTimeBlockId),
          eq(assignment.roleId, roleId),
          inArray(assignment.status, ['pending']),
        ),
      );
    return result?.cnt ?? 0;
  }
}
