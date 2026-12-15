import {
  actuallyServes,
  assignment,
  availabilityCheck,
  event,
  eventTimeBlock,
  eventTimeBlockMove,
  ministry,
  ministryMembership,
  ministryParticipation,
  role,
  scheduleLastTold,
  sector,
  shift,
  shiftRequirement,
  swapRequest,
  unavailableShift,
  user,
  volunteer,
} from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { compareInstants, fromDate, nowAsDate, toDate } from '@lunalabs/time';
import {
  and,
  asc,
  eq,
  exists,
  getTableColumns,
  gt,
  inArray,
  isNull,
  lt,
  ne,
  notInArray,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import {
  AssignmentId,
  EventTimeBlockId,
  MinistryId,
  ShiftId,
  UserId,
  VolunteerId,
} from '../../domain/branded-ids';
import type {
  CancelEventTimeBlockInput,
  CreatePlanningEventInput,
  CreatePlanningEventTimeBlockInput,
  CycleCancellations,
  DeletePlanningEventInput,
  DeleteScopeUnavailableShiftsInput,
  EventShiftBounds,
  GetPlanningEventInput,
  HiddenEventScopes,
  ListCancellationScopeAssignmentsInput,
  ListCycleCancellationsInput,
  ListCycleEventsInput,
  ListEventShiftsInput,
  ListHiddenEventScopesInput,
  ListMoveClashCandidatesInput,
  ListMoveScopeAssignmentsInput,
  ListScopeParticipatingMinistriesInput,
  LockEventParticipationsInput,
  MoveEventTimeBlocksInput,
  PlanningEventRepository,
  RemoveLastToldAssignmentsInput,
  RetimeEventTimeBlocksInput,
  ScopeParticipatingMinistry,
  SeededMinistry,
  SeedPlanningParticipationsInput,
  UpdatePlanningEventInput,
} from '../../domain/contracts/infrastructure/planning-event.repository';
import {
  ACTIVE_ASSIGNMENT_STATUSES,
  PUBLISHED_ASSIGNMENT_STATUSES,
} from '../../domain/entities/assignment';
import type {
  Event,
  EventWithEventTimeBlocks,
} from '../../domain/entities/event';
import { deriveScheduleParticipationState } from '../../domain/entities/ministry-participation';
import type { CancellationScopeAssignment } from '../../domain/services/planning/event-cancellation.types';
import type {
  MoveClashCandidate,
  MoveScopeAssignment,
} from '../../domain/services/planning/event-move.types';
import { mapEvent } from '../mappers/event.mapper';
import type { AnyDrizzleDb } from './drizzle-db.types';
import type { DrizzlePlanningEventRepositoryInput } from './drizzle-planning-event.repository.types';
import { withRequirements } from './event-time-block-requirements';
import {
  assertPlaceAddresses,
  getClient,
  isValidUuid,
  withChurchIsolation,
} from './helpers';
import { shownEventTimeBlock } from './live-event-time-block';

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
        asc(event.title),
        asc(event.id),
      );

    if (eventRows.length === 0) return [];
    // One query for every block, one for every requirement (#1487 P12).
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
    const blocks = await withRequirements({ db, rows: eventTimeBlockRows });
    return eventRows.map((eventRow) => ({
      event: mapEvent(eventRow),
      eventTimeBlocks: blocks.filter((block) => block.eventId === eventRow.id),
    }));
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

  async seedParticipations(
    input: SeedPlanningParticipationsInput,
  ): Promise<SeededMinistry[]> {
    const db = getClient({ db: this.db, tx: input.tx });
    const ministries = await db
      .select({ id: ministry.id, name: ministry.name })
      .from(ministry)
      .where(
        and(
          withChurchIsolation({ table: ministry, churchId: input.churchId }),
          isNull(ministry.deletedAt),
        ),
      )
      .orderBy(asc(sql`lower(${ministry.name})`), asc(ministry.id))
      // Serializes with a concurrent archive (see `MinistryRepository.lockActive`).
      .for('share');

    if (ministries.length === 0) {
      return [];
    }

    // The Schedule's state over Events not cancelled, a cancelled block's
    // inclusion included: Ask moves every participation together, so a new
    // Event joins the state the others hold (the list's stage skips those blocks).
    // list-order: distinct rows, ordered by every selected column
    const serving = await db
      .selectDistinct({
        ministryId: ministryParticipation.ministryId,
        state: ministryParticipation.state,
      })
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(
        actuallyServes,
        eq(actuallyServes.ministryId, ministryParticipation.ministryId),
      )
      .innerJoin(
        eventTimeBlock,
        and(
          eq(eventTimeBlock.id, actuallyServes.eventTimeBlockId),
          eq(eventTimeBlock.eventId, ministryParticipation.eventId),
        ),
      )
      .where(
        and(
          withChurchIsolation({
            table: ministryParticipation,
            churchId: input.churchId,
          }),
          eq(event.cycleId, input.cycleId),
          ne(event.status, 'cancelled'),
        ),
      )
      .orderBy(
        asc(ministryParticipation.ministryId),
        asc(ministryParticipation.state),
      );

    await db.insert(ministryParticipation).values(
      ministries.map((ministryRow) => ({
        churchId: input.churchId,
        ministryId: ministryRow.id,
        eventId: input.eventId,
        state: deriveScheduleParticipationState({
          servingStates: serving
            .filter((row) => row.ministryId === ministryRow.id)
            .map((row) => row.state),
        }),
      })),
    );
    return ministries.map((row) => ({
      id: row.id as MinistryId,
      name: row.name,
    }));
  }

  async listMoveScopeAssignments({
    churchId,
    eventId,
    eventTimeBlockId,
    tx,
  }: ListMoveScopeAssignmentsInput): Promise<MoveScopeAssignment[]> {
    const conditions: SQL[] = [
      withChurchIsolation({ table: assignment, churchId }),
      eq(eventTimeBlock.eventId, eventId),
      inArray(assignment.status, ACTIVE_ASSIGNMENT_STATUSES),
    ];
    if (eventTimeBlockId) {
      conditions.push(eq(eventTimeBlock.id, eventTimeBlockId));
    }
    const rows = await getClient({ db: this.db, tx })
      .select({
        assignmentId: assignment.id,
        eventTimeBlockId: shift.eventTimeBlockId,
        shiftId: shift.id,
        volunteerId: assignment.volunteerId,
        volunteerName: user.name,
        ministryId: ministry.id,
        ministryName: ministry.name,
        shiftStart: shift.startTime,
        shiftEnd: shift.endTime,
      })
      .from(assignment)
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(volunteer, eq(volunteer.id, assignment.volunteerId))
      .innerJoin(user, eq(user.id, volunteer.userId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, assignment.participationId),
      )
      .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
      .where(and(...conditions))
      .orderBy(asc(shift.startTime), asc(assignment.id));

    return rows.map((row) => ({
      assignmentId: AssignmentId.from(row.assignmentId),
      eventTimeBlockId: EventTimeBlockId.from(row.eventTimeBlockId),
      shiftId: ShiftId.from(row.shiftId),
      volunteerId: VolunteerId.from(row.volunteerId),
      volunteerName: row.volunteerName,
      ministryId: MinistryId.from(row.ministryId),
      ministryName: row.ministryName,
      shiftStart: fromDate({ date: row.shiftStart }),
      shiftEnd: fromDate({ date: row.shiftEnd }),
    }));
  }

  async listMoveClashCandidates({
    churchId,
    volunteerIds,
    excludedEventTimeBlockIds,
    startTime,
    endTime,
    tx,
  }: ListMoveClashCandidatesInput): Promise<MoveClashCandidate[]> {
    if (volunteerIds.length === 0) return [];
    const conditions: SQL[] = [
      withChurchIsolation({ table: assignment, churchId }),
      inArray(assignment.volunteerId, volunteerIds),
      inArray(assignment.status, ACTIVE_ASSIGNMENT_STATUSES),
      // Strict overlap: back-to-back Shifts are compatible.
      lt(shift.startTime, endTime),
      gt(shift.endTime, startTime),
    ];
    if (excludedEventTimeBlockIds.length > 0) {
      conditions.push(
        notInArray(shift.eventTimeBlockId, excludedEventTimeBlockIds),
      );
    }
    const rows = await getClient({ db: this.db, tx })
      .select({
        volunteerId: assignment.volunteerId,
        shiftStart: shift.startTime,
        shiftEnd: shift.endTime,
      })
      .from(assignment)
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .where(and(...conditions))
      .orderBy(asc(shift.startTime), asc(assignment.id));

    return rows.map((row) => ({
      volunteerId: VolunteerId.from(row.volunteerId),
      shiftStart: fromDate({ date: row.shiftStart }),
      shiftEnd: fromDate({ date: row.shiftEnd }),
    }));
  }

  async lockParticipations({
    churchId,
    eventId,
    tx,
  }: LockEventParticipationsInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .select({ id: ministryParticipation.id })
      .from(ministryParticipation)
      .where(
        and(
          withChurchIsolation({ table: ministryParticipation, churchId }),
          eq(ministryParticipation.eventId, eventId),
        ),
      )
      .orderBy(asc(ministryParticipation.id))
      .for('no key update');
  }

  async listScopeParticipatingMinistries({
    churchId,
    cycleId,
    eventId,
    eventTimeBlockIds,
    tx,
  }: ListScopeParticipatingMinistriesInput): Promise<
    ScopeParticipatingMinistry[]
  > {
    if (eventTimeBlockIds.length === 0) return [];
    const client = getClient({ db: this.db, tx });
    const optedIn = client
      .select({ id: eventTimeBlock.id })
      .from(actuallyServes)
      .innerJoin(
        eventTimeBlock,
        eq(eventTimeBlock.id, actuallyServes.eventTimeBlockId),
      )
      .where(
        and(
          eq(actuallyServes.ministryId, ministryParticipation.ministryId),
          eq(eventTimeBlock.eventId, ministryParticipation.eventId),
          inArray(actuallyServes.eventTimeBlockId, eventTimeBlockIds),
        ),
      );
    const staffing = client
      .select({ id: shift.id })
      .from(shift)
      .where(
        and(
          eq(shift.participationId, ministryParticipation.id),
          inArray(shift.eventTimeBlockId, eventTimeBlockIds),
        ),
      );
    const answered = client
      .select({ id: availabilityCheck.id })
      .from(availabilityCheck)
      .innerJoin(
        ministryMembership,
        eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
      )
      .where(
        and(
          eq(availabilityCheck.cycleId, cycleId),
          eq(availabilityCheck.state, 'confirmed'),
          eq(ministryMembership.ministryId, ministry.id),
        ),
      );
    const rows = await client
      .select({
        id: ministry.id,
        name: ministry.name,
        answersGiven: sql<boolean>`${exists(answered)}`,
      })
      .from(ministryParticipation)
      .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
      .where(
        and(
          withChurchIsolation({ table: ministryParticipation, churchId }),
          eq(ministryParticipation.eventId, eventId),
          isNull(ministry.deletedAt),
          sql`(${exists(optedIn)} or ${exists(staffing)})`,
        ),
      )
      .orderBy(asc(ministry.name), asc(ministry.id));

    return rows.map((row) => ({
      id: MinistryId.from(row.id),
      name: row.name,
      answersGiven: row.answersGiven,
    }));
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

  async retimeEventTimeBlocks({
    churchId,
    eventTimeBlocks,
    shifts,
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

  async listCancellationScopeAssignments({
    churchId,
    eventId,
    eventTimeBlockId,
    tx,
  }: ListCancellationScopeAssignmentsInput): Promise<
    CancellationScopeAssignment[]
  > {
    const client = getClient({ db: this.db, tx });
    const conditions: SQL[] = [
      withChurchIsolation({ table: assignment, churchId }),
      eq(eventTimeBlock.eventId, eventId),
      inArray(assignment.status, ACTIVE_ASSIGNMENT_STATUSES),
    ];
    if (eventTimeBlockId) {
      conditions.push(eq(eventTimeBlock.id, eventTimeBlockId));
    }
    const openRequest = client
      .select({ id: swapRequest.id })
      .from(swapRequest)
      .where(
        and(
          eq(swapRequest.assignmentId, assignment.id),
          eq(swapRequest.status, 'open'),
        ),
      );
    const published = and(
      eq(ministryParticipation.state, 'published'),
      inArray(assignment.status, [...PUBLISHED_ASSIGNMENT_STATUSES]),
    );
    const rows = await client
      .select({
        assignmentId: assignment.id,
        eventTimeBlockId: shift.eventTimeBlockId,
        shiftId: shift.id,
        volunteerId: assignment.volunteerId,
        userId: volunteer.userId,
        ministryId: ministry.id,
        ministryName: ministry.name,
        roleName: role.name,
        sectorName: sector.name,
        shiftStart: shift.startTime,
        shiftEnd: shift.endTime,
        published: sql<boolean>`${published}`,
        openSwapRequest: sql<boolean>`${exists(openRequest)}`,
      })
      .from(assignment)
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(volunteer, eq(volunteer.id, assignment.volunteerId))
      .innerJoin(role, eq(role.id, assignment.roleId))
      .innerJoin(
        shiftRequirement,
        eq(shiftRequirement.id, assignment.shiftRequirementId),
      )
      .innerJoin(sector, eq(sector.id, shiftRequirement.sectorId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, assignment.participationId),
      )
      .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
      .where(and(...conditions))
      .orderBy(asc(shift.startTime), asc(assignment.id));

    return rows.map((row) => ({
      assignmentId: AssignmentId.from(row.assignmentId),
      eventTimeBlockId: EventTimeBlockId.from(row.eventTimeBlockId),
      shiftId: ShiftId.from(row.shiftId),
      volunteerId: VolunteerId.from(row.volunteerId),
      userId: UserId.from(row.userId),
      ministryId: MinistryId.from(row.ministryId),
      ministryName: row.ministryName,
      roleName: row.roleName,
      sectorName: row.sectorName,
      shiftStart: fromDate({ date: row.shiftStart }),
      shiftEnd: fromDate({ date: row.shiftEnd }),
      published: row.published,
      openSwapRequest: row.openSwapRequest,
    }));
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

  async deleteScopeUnavailableShifts({
    churchId,
    eventTimeBlockIds,
    tx,
  }: DeleteScopeUnavailableShiftsInput): Promise<number> {
    if (eventTimeBlockIds.length === 0) return 0;
    const client = getClient({ db: this.db, tx });
    const scopeShifts = client
      .select({ id: shift.id })
      .from(shift)
      .where(
        and(
          withChurchIsolation({ table: shift, churchId }),
          inArray(shift.eventTimeBlockId, eventTimeBlockIds),
        ),
      );
    const deleted = await client
      .delete(unavailableShift)
      .where(
        and(
          withChurchIsolation({ table: unavailableShift, churchId }),
          inArray(unavailableShift.shiftId, scopeShifts),
        ),
      )
      .returning({ id: unavailableShift.id });
    return deleted.length;
  }

  async removeLastToldAssignments({
    churchId,
    cycleId,
    assignmentIds,
    tx,
  }: RemoveLastToldAssignmentsInput): Promise<void> {
    if (assignmentIds.length === 0) return;
    const ids = sql.join(
      assignmentIds.map((id) => sql`${id}`),
      sql`, `,
    );
    const cancelled = sql`entry.value ->> 'assignmentId' in (${ids})`;
    // toldAt stays: a cover closed since the last send is still news to it.
    await getClient({ db: this.db, tx })
      .update(scheduleLastTold)
      .set({
        assignments: sql`coalesce((
          select jsonb_agg(entry.value order by entry.position)
          from jsonb_array_elements(${scheduleLastTold.assignments})
            with ordinality as entry(value, position)
          where not (${cancelled})
        ), '[]'::jsonb)`,
      })
      .where(
        and(
          eq(scheduleLastTold.churchId, churchId),
          eq(scheduleLastTold.cycleId, cycleId),
          sql`exists (
            select 1
            from jsonb_array_elements(${scheduleLastTold.assignments}) as entry(value)
            where ${cancelled}
          )`,
        ),
      );
  }
}
