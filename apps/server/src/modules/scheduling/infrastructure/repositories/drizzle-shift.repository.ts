import {
  actuallyServes,
  assignment,
  event,
  eventTimeBlock,
  ministry,
  ministryParticipation,
  ministrySchedulingSettings,
  role,
  sector,
  shift,
  shiftRequirement,
} from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { addMinutes, fromDate, nowAsDate, toDate } from '@lunalabs/time';
import {
  and,
  asc,
  eq,
  exists,
  gt,
  inArray,
  isNull,
  lt,
  max,
  min,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { ShiftId } from '../../domain/branded-ids/shift-id';
import type {
  CreateEventTimeBlockShiftsInput,
  CreateShiftsInput,
  CycleCancellations,
  DeleteShiftInput,
  DeleteShiftRequirementsInput,
  DeleteShiftsByEventTimeBlockInput,
  EventShiftBounds,
  GetRequirementForShiftInput,
  GetShiftInput,
  ListCycleCancellationsInput,
  ListEventShiftsInput,
  ListRequirementsByEventTimeBlocksInput,
  ListRequirementsByIdsInput,
  ListRequirementsByParticipationInput,
  ListRequirementsByParticipationsInput,
  ListShiftConflictFactsInput,
  ListShiftsByEventTimeBlockInput,
  ListShiftsByIdsInput,
  ListShiftsByParticipationInput,
  ListShiftsByParticipationsInput,
  ListWrapUpShiftsInput,
  MoveEventShiftsInput,
  RetimeShiftsInput,
  SaveShiftRequirementInput,
  ShiftConflictFacts,
  ShiftRepository,
  UpdateShiftInput,
  WrapUpShifts,
} from '../../domain/contracts/infrastructure/shift.repository';
import { ACTIVE_ASSIGNMENT_STATUSES } from '../../domain/entities/assignment';
import type { Shift } from '../../domain/entities/shift';
import type { ShiftRequirement } from '../../domain/entities/shift-requirement';
import type { ArrivalShift } from '../../domain/services/scheduling/arrival-time.types';
import { MAX_MINISTRY_MINUTES } from '../../domain/services/scheduling/ministry-minutes';
import { mapShift } from '../mappers/shift.mapper';
import { mapShiftRequirement } from '../mappers/shift-requirement.mapper';
import type { DrizzleShiftRepositoryInput } from './drizzle-shift.repository.types';
import {
  actuallyServesOfParticipation,
  eventTimeBlockServedByParticipation,
} from './participation-actually-serves';
import { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import {
  getClient,
  isValidUuid,
  nameOrder,
  withChurchIsolation,
} from '@/modules/core/infrastructure/repositories/helpers';
import {
  liveEventTimeBlock,
  shownEventTimeBlock,
} from '@/modules/core/infrastructure/repositories/live-event-time-block';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleShiftRepository implements ShiftRepository {
  constructor({ db }: DrizzleShiftRepositoryInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  async listConflictFacts(
    input: ListShiftConflictFactsInput,
  ): Promise<ShiftConflictFacts[]> {
    if (input.shiftIds.length === 0) return [];
    const db = getClient({ db: this.db, tx: input.tx });
    const rows = await db
      .select({ shift, ministryName: ministry.name, eventTitle: event.title })
      .from(shift)
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shift.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
      .where(
        and(
          inArray(shift.id, input.shiftIds),
          withChurchIsolation({ table: shift, churchId: input.churchId }),
          withChurchIsolation({
            table: ministryParticipation,
            churchId: input.churchId,
          }),
          withChurchIsolation({ table: event, churchId: input.churchId }),
          withChurchIsolation({ table: ministry, churchId: input.churchId }),
        ),
      )
      .orderBy(asc(shift.startTime), asc(shift.id));
    return rows.map(({ shift: row, ministryName, eventTitle }) => ({
      shift: mapShift(row),
      ministryName,
      eventTitle,
    }));
  }

  async listWrapUpShifts({
    churchId,
    target,
    volunteerId,
    tx,
  }: ListWrapUpShiftsInput): Promise<WrapUpShifts> {
    const sibling = alias(shift, 'wrap_up_sibling_shift');
    const blockEnd = getClient({ db: this.db, tx })
      .select({ end: max(sibling.endTime) })
      .from(sibling)
      .where(
        and(
          eq(sibling.participationId, shift.participationId),
          eq(sibling.eventTimeBlockId, shift.eventTimeBlockId),
          withChurchIsolation({ table: sibling, churchId }),
        ),
      );
    const booked = getClient({ db: this.db, tx })
      .select({ id: assignment.id })
      .from(assignment)
      .where(
        and(
          eq(assignment.shiftId, shift.id),
          eq(assignment.volunteerId, volunteerId),
          inArray(assignment.status, [...ACTIVE_ASSIGNMENT_STATUSES]),
          withChurchIsolation({ table: assignment, churchId }),
        ),
      );
    // Only Assignments this near can start in, or own, a window touching the target.
    const reachFrom = addMinutes({
      instant: target.startTime,
      minutes: -MAX_MINISTRY_MINUTES,
    });
    const reachTo = addMinutes({
      instant: target.endTime,
      minutes: MAX_MINISTRY_MINUTES,
    });
    const rows = await getClient({ db: this.db, tx })
      .select({
        shift,
        ministryId: ministry.id,
        ministryName: ministry.name,
        // A Ministry without its settings row has Wrap-up 0.
        wrapUpMinutes: sql<number>`coalesce(${ministrySchedulingSettings.wrapUpMinutes}, 0)`,
        lastInBlock: sql<boolean>`${shift.endTime} = (${blockEnd})`,
      })
      .from(shift)
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shift.participationId),
      )
      .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
      // Nothing keeps one settings row per Ministry, so a missing one hides no Shift.
      .leftJoin(
        ministrySchedulingSettings,
        eq(ministrySchedulingSettings.ministryId, ministry.id),
      )
      .where(
        and(
          withChurchIsolation({ table: shift, churchId }),
          withChurchIsolation({ table: ministryParticipation, churchId }),
          withChurchIsolation({ table: ministry, churchId }),
          or(
            eq(shift.id, target.id),
            and(
              ne(shift.id, target.id),
              exists(booked),
              gt(shift.endTime, toDate({ instant: reachFrom })),
              lt(shift.startTime, toDate({ instant: reachTo })),
            ),
          ),
        ),
      )
      .orderBy(asc(shift.startTime), asc(shift.id));
    const shifts = rows.map((row) => ({
      shift: mapShift(row.shift),
      ministryId: MinistryId.from(row.ministryId),
      ministryName: row.ministryName,
      wrapUpMinutes: row.wrapUpMinutes,
      lastInBlock: row.lastInBlock,
    }));
    const found = shifts.find(({ shift: { id } }) => id === target.id);
    if (!found) throw new NotFoundError('Shift not found');
    return {
      target: found,
      bookings: shifts.filter(({ shift: { id } }) => id !== target.id),
    };
  }

  async createMany(input: CreateShiftsInput): Promise<Shift[]> {
    if (input.shifts.length === 0) {
      return [];
    }

    const db = getClient({ db: this.db, tx: input.tx });
    const rows = await db
      .insert(shift)
      .values(
        input.shifts.map((entity) => ({
          id: entity.id,
          churchId: input.churchId,
          participationId: entity.participationId,
          eventTimeBlockId: entity.eventTimeBlockId,
          startTime: toDate({ instant: entity.startTime }),
          endTime: toDate({ instant: entity.endTime }),
          label: entity.label ?? null,
        })),
      )
      .returning();

    return rows.map(mapShift);
  }

  async createForEventTimeBlock({
    churchId,
    eventTimeBlock: block,
    tx,
  }: CreateEventTimeBlockShiftsInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    const servesScheduling = exists(
      db
        .select({ ministryId: ministrySchedulingSettings.ministryId })
        .from(ministrySchedulingSettings)
        .where(
          and(
            eq(
              ministrySchedulingSettings.ministryId,
              ministryParticipation.ministryId,
            ),
            isNull(ministrySchedulingSettings.stopRequestedAt),
          ),
        ),
    );
    const servesEvent = exists(
      db
        .select({ ministryId: actuallyServes.ministryId })
        .from(actuallyServes)
        .innerJoin(eventTimeBlock, eventTimeBlockServedByParticipation())
        .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
        .where(and(actuallyServesOfParticipation(), liveEventTimeBlock())),
    );
    // list-order: one shift inserted per participation; order unused
    const participations = await db
      .select()
      .from(ministryParticipation)
      .where(
        and(
          eq(ministryParticipation.eventId, block.eventId),
          withChurchIsolation({ table: ministryParticipation, churchId }),
          or(servesScheduling, servesEvent),
        ),
      );
    if (participations.length) {
      await db.insert(shift).values(
        participations.map((participation) => ({
          churchId,
          participationId: participation.id,
          eventTimeBlockId: block.id,
          startTime: toDate({ instant: block.startTime }),
          endTime: toDate({ instant: block.endTime }),
          label: block.label ?? null,
        })),
      );
    }
  }

  async moveEventShifts({
    churchId,
    eventTimeBlockIds,
    deltaMs,
    tx,
  }: MoveEventShiftsInput): Promise<void> {
    if (eventTimeBlockIds.length === 0) return;
    const client = getClient({ db: this.db, tx });
    const delta = sql`(${deltaMs} * interval '1 millisecond')`;
    await client
      .update(shift)
      .set({
        startTime: sql`${shift.startTime} + ${delta}`,
        endTime: sql`${shift.endTime} + ${delta}`,
      })
      .where(
        and(
          withChurchIsolation({ table: shift, churchId }),
          inArray(shift.eventTimeBlockId, eventTimeBlockIds),
        ),
      );
  }

  async listEventShifts({
    churchId,
    eventTimeBlockIds,
    tx,
  }: ListEventShiftsInput): Promise<EventShiftBounds[]> {
    if (eventTimeBlockIds.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .select({
        shiftId: shift.id,
        eventTimeBlockId: shift.eventTimeBlockId,
        start: shift.startTime,
        end: shift.endTime,
      })
      .from(shift)
      .where(
        and(
          withChurchIsolation({ table: shift, churchId }),
          inArray(shift.eventTimeBlockId, eventTimeBlockIds),
        ),
      )
      .orderBy(asc(shift.startTime), asc(shift.id));
    return rows.map((row) => ({
      shiftId: ShiftId.from(row.shiftId),
      eventTimeBlockId: EventTimeBlockId.from(row.eventTimeBlockId),
      start: fromDate({ date: row.start }),
      end: fromDate({ date: row.end }),
    }));
  }

  async retimeShifts({
    churchId,
    shifts,
    tx,
  }: RetimeShiftsInput): Promise<void> {
    const client = getClient({ db: this.db, tx });
    for (const { shiftId, start, end } of shifts) {
      await client
        .update(shift)
        .set({
          startTime: toDate({ instant: start }),
          endTime: toDate({ instant: end }),
        })
        .where(
          and(
            withChurchIsolation({ table: shift, churchId }),
            eq(shift.id, shiftId),
          ),
        );
    }
  }

  async getById(input: GetShiftInput): Promise<Shift> {
    if (!isValidUuid(input.shiftId)) {
      throw new NotFoundError(`Shift not found: ${input.shiftId}`);
    }

    const db = getClient({ db: this.db, tx: input.tx });
    // list-order: one shift by primary key
    const [row] = await db
      .select()
      .from(shift)
      .where(
        and(
          eq(shift.id, input.shiftId),
          withChurchIsolation({ table: shift, churchId: input.churchId }),
        ),
      );

    if (!row) {
      throw new NotFoundError(`Shift not found: ${input.shiftId}`);
    }

    return mapShift(row);
  }

  async listByIds({
    churchId,
    shiftIds,
    tx,
  }: ListShiftsByIdsInput): Promise<Shift[]> {
    if (shiftIds.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .select()
      .from(shift)
      .where(
        and(
          inArray(shift.id, shiftIds),
          withChurchIsolation({ table: shift, churchId }),
        ),
      )
      .orderBy(asc(shift.startTime), asc(shift.id));
    return rows.map(mapShift);
  }

  async listArrivalShifts({
    churchId,
    shiftIds,
    tx,
  }: ListShiftsByIdsInput): Promise<ArrivalShift[]> {
    if (shiftIds.length === 0) return [];
    const db = getClient({ db: this.db, tx });
    const sibling = alias(shift, 'arrival_sibling_shift');
    const blockStart = db
      .select({ start: min(sibling.startTime) })
      .from(sibling)
      .where(
        and(
          eq(sibling.participationId, shift.participationId),
          eq(sibling.eventTimeBlockId, shift.eventTimeBlockId),
          withChurchIsolation({ table: sibling, churchId }),
        ),
      );
    const rows = await db
      .select({
        shift,
        // A Ministry without its settings row has Prep 0.
        prepMinutes: sql<number>`coalesce(${ministrySchedulingSettings.prepMinutes}, 0)`,
        firstInBlock: sql<boolean>`${shift.startTime} = (${blockStart})`,
      })
      .from(shift)
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shift.participationId),
      )
      // Nothing keeps one settings row per Ministry, so a missing one hides no Shift.
      .leftJoin(
        ministrySchedulingSettings,
        eq(
          ministrySchedulingSettings.ministryId,
          ministryParticipation.ministryId,
        ),
      )
      .where(
        and(
          inArray(shift.id, shiftIds),
          withChurchIsolation({ table: shift, churchId }),
          withChurchIsolation({ table: ministryParticipation, churchId }),
        ),
      )
      .orderBy(asc(shift.startTime), asc(shift.id));
    return rows.map((row) => ({
      shift: mapShift(row.shift),
      prepMinutes: row.prepMinutes,
      firstInBlock: row.firstInBlock,
    }));
  }

  listByParticipation({
    participationId,
    ...input
  }: ListShiftsByParticipationInput): Promise<Shift[]> {
    return this.listByParticipations({
      ...input,
      participationIds: [participationId],
    });
  }

  async listByParticipations(
    input: ListShiftsByParticipationsInput,
  ): Promise<Shift[]> {
    if (input.participationIds.length === 0) return [];
    const db = getClient({ db: this.db, tx: input.tx });
    const rows = await db
      .select({ shift })
      .from(shift)
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
      .where(
        and(
          inArray(shift.participationId, input.participationIds),
          withChurchIsolation({ table: shift, churchId: input.churchId }),
          input.shownOnly ? shownEventTimeBlock() : undefined,
        ),
      )
      .orderBy(asc(shift.startTime), asc(shift.id));

    return rows.map((row) => mapShift(row.shift));
  }

  async listByEventTimeBlock(
    input: ListShiftsByEventTimeBlockInput,
  ): Promise<Shift[]> {
    const db = getClient({ db: this.db, tx: input.tx });
    const query = db
      .select()
      .from(shift)
      .where(
        and(
          eq(shift.participationId, input.participationId),
          eq(shift.eventTimeBlockId, input.eventTimeBlockId),
          withChurchIsolation({ table: shift, churchId: input.churchId }),
        ),
      )
      .orderBy(asc(shift.startTime), asc(shift.id));
    const rows = await (input.forUpdate ? query.for('update') : query);

    return rows.map(mapShift);
  }

  async update(input: UpdateShiftInput): Promise<Shift> {
    const db = getClient({ db: this.db, tx: input.tx });
    const [row] = await db
      .update(shift)
      .set({
        ...(input.startTime !== undefined
          ? { startTime: input.startTime }
          : {}),
        ...(input.endTime !== undefined ? { endTime: input.endTime } : {}),
        ...(input.label !== undefined ? { label: input.label } : {}),
      })
      .where(
        and(
          eq(shift.id, input.shiftId),
          withChurchIsolation({ table: shift, churchId: input.churchId }),
        ),
      )
      .returning();

    if (!row) {
      throw new NotFoundError(`Shift not found: ${input.shiftId}`);
    }

    return mapShift(row);
  }

  async deleteById(input: DeleteShiftInput): Promise<void> {
    const db = getClient({ db: this.db, tx: input.tx });
    await db
      .delete(shift)
      .where(
        and(
          eq(shift.id, input.shiftId),
          withChurchIsolation({ table: shift, churchId: input.churchId }),
        ),
      );
  }

  async deleteByEventTimeBlock(
    input: DeleteShiftsByEventTimeBlockInput,
  ): Promise<void> {
    const db = getClient({ db: this.db, tx: input.tx });
    await db
      .delete(shift)
      .where(
        and(
          eq(shift.participationId, input.participationId),
          eq(shift.eventTimeBlockId, input.eventTimeBlockId),
          withChurchIsolation({ table: shift, churchId: input.churchId }),
        ),
      );
  }

  async saveRequirement(
    input: SaveShiftRequirementInput,
  ): Promise<ShiftRequirement> {
    const db = getClient({ db: this.db, tx: input.tx });
    const [existing] = await db
      .select()
      .from(shiftRequirement)
      .where(
        and(
          eq(shiftRequirement.shiftId, input.shiftId),
          eq(shiftRequirement.roleId, input.roleId),
          eq(shiftRequirement.sectorId, input.sectorId),
          withChurchIsolation({
            table: shiftRequirement,
            churchId: input.churchId,
          }),
        ),
      )
      .limit(1);

    const [row] = existing
      ? await db
          .update(shiftRequirement)
          .set({
            peopleNeeded: input.peopleNeeded,
            notes: input.notes ?? null,
          })
          .where(eq(shiftRequirement.id, existing.id))
          .returning()
      : await db
          .insert(shiftRequirement)
          .values({
            churchId: input.churchId,
            participationId: input.participationId,
            shiftId: input.shiftId,
            roleId: input.roleId,
            sectorId: input.sectorId,
            peopleNeeded: input.peopleNeeded,
            notes: input.notes ?? null,
          })
          .returning();

    if (!row) {
      throw new Error('Shift requirement upsert failed');
    }

    // list-order: one sector by primary key
    const [named] = await db
      .select({ name: sector.name })
      .from(sector)
      .where(eq(sector.id, row.sectorId));

    if (!named) {
      throw new Error('Shift requirement Sector not found');
    }

    return mapShiftRequirement({ row, sectorName: named.name });
  }

  async deleteRequirements({
    churchId,
    shiftRequirementIds,
    tx,
  }: DeleteShiftRequirementsInput): Promise<void> {
    if (shiftRequirementIds.length === 0) return;
    await getClient({ db: this.db, tx })
      .delete(shiftRequirement)
      .where(
        and(
          inArray(shiftRequirement.id, shiftRequirementIds),
          withChurchIsolation({ table: shiftRequirement, churchId }),
        ),
      );
  }

  async listRequirementsByEventTimeBlocks({
    churchId,
    eventTimeBlockIds,
    tx,
  }: ListRequirementsByEventTimeBlocksInput): Promise<ShiftRequirement[]> {
    if (eventTimeBlockIds.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .select({
        requirement: shiftRequirement,
        sectorName: sector.name,
        eventTimeBlockId: shift.eventTimeBlockId,
      })
      .from(shiftRequirement)
      .innerJoin(shift, eq(shift.id, shiftRequirement.shiftId))
      .innerJoin(sector, eq(sector.id, shiftRequirement.sectorId))
      .innerJoin(role, eq(role.id, shiftRequirement.roleId))
      .where(
        and(
          inArray(shift.eventTimeBlockId, eventTimeBlockIds),
          withChurchIsolation({ table: shiftRequirement, churchId }),
        ),
      )
      .orderBy(
        asc(sql`lower(${sector.name})`),
        asc(sql`lower(${role.name})`),
        asc(shiftRequirement.id),
      );
    return rows.map(({ requirement, sectorName, eventTimeBlockId }) =>
      mapShiftRequirement({ row: requirement, sectorName, eventTimeBlockId }),
    );
  }

  async listRequirementsByIds(
    input: ListRequirementsByIdsInput,
  ): Promise<ShiftRequirement[]> {
    if (input.shiftRequirementIds.length === 0) return [];
    const db = getClient({ db: this.db, tx: input.tx });
    // list-order: callers read the requirements into a Map by id or a Set of Shift ids
    const rows = await db
      .select({ requirement: shiftRequirement, sectorName: sector.name })
      .from(shiftRequirement)
      .innerJoin(sector, eq(sector.id, shiftRequirement.sectorId))
      .where(
        and(
          inArray(shiftRequirement.id, input.shiftRequirementIds),
          withChurchIsolation({
            table: shiftRequirement,
            churchId: input.churchId,
          }),
          withChurchIsolation({ table: sector, churchId: input.churchId }),
        ),
      );
    return rows.map(({ requirement, sectorName }) =>
      mapShiftRequirement({ row: requirement, sectorName }),
    );
  }

  listRequirementsByParticipation({
    participationId,
    ...input
  }: ListRequirementsByParticipationInput): Promise<ShiftRequirement[]> {
    return this.listRequirementsByParticipations({
      ...input,
      participationIds: [participationId],
    });
  }

  async listRequirementsByParticipations(
    input: ListRequirementsByParticipationsInput,
  ): Promise<ShiftRequirement[]> {
    if (input.participationIds.length === 0) return [];
    const db = getClient({ db: this.db, tx: input.tx });
    const rows = await db
      .select({ requirement: shiftRequirement, sectorName: sector.name })
      .from(shiftRequirement)
      .innerJoin(sector, eq(sector.id, shiftRequirement.sectorId))
      .innerJoin(role, eq(role.id, shiftRequirement.roleId))
      .innerJoin(shift, eq(shift.id, shiftRequirement.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
      .where(
        and(
          inArray(shiftRequirement.participationId, input.participationIds),
          withChurchIsolation({
            table: shiftRequirement,
            churchId: input.churchId,
          }),
          input.requirements === 'all' || !input.requirements
            ? undefined
            : liveEventTimeBlock(),
          input.requirements === 'upcoming'
            ? and(
                gt(shift.startTime, nowAsDate()),
                isNull(sector.archivedAt),
                isNull(role.archivedAt),
              )
            : undefined,
        ),
      )
      .orderBy(
        ...(input.order === 'name'
          ? [
              asc(nameOrder({ name: sector.name })),
              asc(nameOrder({ name: role.name })),
            ]
          : [asc(sql`lower(${sector.name})`), asc(sql`lower(${role.name})`)]),
        asc(shiftRequirement.id),
      );

    return rows.map(({ requirement, sectorName }) =>
      mapShiftRequirement({
        row: requirement,
        sectorName,
      }),
    );
  }

  async getRequirementForShift(
    input: GetRequirementForShiftInput,
  ): Promise<ShiftRequirement> {
    const db = getClient({ db: this.db, tx: input.tx });
    const requirementShiftJoin = eq(shift.id, shiftRequirement.shiftId);
    const requirementSectorJoin = eq(sector.id, shiftRequirement.sectorId);
    const requirementConditions = [
      eq(shiftRequirement.id, input.shiftRequirementId),
      eq(shiftRequirement.shiftId, input.shiftId),
      eq(shiftRequirement.participationId, shift.participationId),
      withChurchIsolation({
        table: shiftRequirement,
        churchId: input.churchId,
      }),
      withChurchIsolation({ table: shift, churchId: input.churchId }),
    ];
    const requirementPredicate = and(...requirementConditions);
    // list-order: one requirement by id, joined to its own shift and sector
    const [row] = await db
      .select({
        requirement: shiftRequirement,
        sectorName: sector.name,
        eventTimeBlockId: shift.eventTimeBlockId,
      })
      .from(shiftRequirement)
      .innerJoin(shift, requirementShiftJoin)
      .innerJoin(sector, requirementSectorJoin)
      .where(requirementPredicate);

    if (!row) throw new NotFoundError('Shift requirement not found');
    const { requirement, sectorName, eventTimeBlockId } = row;
    return mapShiftRequirement({
      row: requirement,
      sectorName,
      eventTimeBlockId,
    });
  }

  // TS twin: `compareScheduleAssignments` (application/db-schedule-change-reader.ts).
  async listCycleCancellations({
    churchId,
    cycleIds,
    tx,
  }: ListCycleCancellationsInput): Promise<CycleCancellations[]> {
    if (cycleIds.length === 0) return [];
    const eventCancelled = eq(event.status, 'cancelled');
    const rows = await getClient({ db: this.db, tx })
      .select({
        cycleId: event.cycleId,
        eventId: event.id,
        eventCancelled: sql<boolean>`${eventCancelled}`,
        shiftId: shiftRequirement.shiftId,
      })
      .from(event)
      .leftJoin(
        eventTimeBlock,
        and(
          eq(eventTimeBlock.eventId, event.id),
          or(eventCancelled, eq(eventTimeBlock.status, 'cancelled')),
        ),
      )
      .leftJoin(shift, eq(shift.eventTimeBlockId, eventTimeBlock.id))
      .leftJoin(shiftRequirement, eq(shiftRequirement.shiftId, shift.id))
      .where(
        and(
          inArray(event.cycleId, cycleIds),
          withChurchIsolation({ table: event, churchId }),
          or(eventCancelled, sql`${eventTimeBlock.id} is not null`),
        ),
      )
      .orderBy(
        asc(event.cycleId),
        asc(event.id),
        asc(shiftRequirement.shiftId),
        asc(shiftRequirement.id),
      );
    const byCycle = new Map<string, CycleCancellations>();
    for (const row of rows) {
      const cancellations = byCycle.get(row.cycleId) ?? {
        cycleId: row.cycleId as CycleCancellations['cycleId'],
        eventIds: [],
        shiftIds: [],
      };
      const eventId = row.eventId as CycleCancellations['eventIds'][number];
      if (row.eventCancelled && !cancellations.eventIds.includes(eventId))
        cancellations.eventIds.push(eventId);
      if (row.shiftId)
        cancellations.shiftIds.push(
          row.shiftId as CycleCancellations['shiftIds'][number],
        );
      byCycle.set(row.cycleId, cancellations);
    }
    return [...byCycle.values()];
  }
}
