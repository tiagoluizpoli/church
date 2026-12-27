import {
  assignment,
  event,
  eventTimeBlock,
  ministry,
  ministryParticipation,
  role,
  sector,
  shift,
  shiftRequirement,
  swapRequest,
  user,
  volunteer,
} from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { fromDate, toDate } from '@lunalabs/time';
import {
  and,
  asc,
  between,
  count,
  eq,
  exists,
  gt,
  inArray,
  isNull,
  lt,
  not,
  notInArray,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { AssignmentId } from '../../domain/branded-ids/assignment-id';
import { ShiftId } from '../../domain/branded-ids/shift-id';
import type {
  AssignmentRepository,
  AssignmentsByEventInput,
  AssignmentsByEventTimeBlockInput,
  CountAssignmentsByVolunteerInRangeInput,
  CreateAssignmentRepositoryInput,
  FindAssignmentByEventTimeBlockAndVolunteerInput,
  GetAssignmentInput,
  ListAssignmentsByParticipationInput,
  ListAssignmentsByParticipationsInput,
  ListAssignmentsByRangeInput,
  ListAssignmentsByShiftInput,
  ListAssignmentsByVolunteerInRangeInput,
  ListAssignmentsByVolunteersInput,
  ListCancellationScopeAssignmentsInput,
  ListMoveClashCandidatesInput,
  ListMoveScopeAssignmentsInput,
  ListPublishedAssignmentsByVolunteerInput,
  MoveAssignmentRepositoryInput,
  PublishedAssignment,
  UpdateAssignmentStatusRepositoryInput,
} from '../../domain/contracts/infrastructure/assignment.repository';
import {
  ACTIVE_ASSIGNMENT_STATUSES,
  type Assignment,
  PUBLISHED_ASSIGNMENT_STATUSES,
} from '../../domain/entities/assignment';
import type { CancellationScopeAssignment } from '../../domain/services/scheduling/event-cancellation-staffing.types';
import type {
  MoveClashCandidate,
  MoveScopeAssignment,
} from '../../domain/services/scheduling/event-move-staffing.types';
import { mapAssignment } from '../mappers/assignment.mapper';
import type {
  DrizzleAssignmentRepositoryInput,
  ListRangeInput,
  RowsInput,
} from './drizzle-assignment.repository.types';
import { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import {
  getClient,
  isValidUuid,
  withChurchIsolation,
} from '@/modules/core/infrastructure/repositories/helpers';
import {
  liveEventTimeBlock,
  shownEventTimeBlock,
} from '@/modules/core/infrastructure/repositories/live-event-time-block';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleAssignmentRepository implements AssignmentRepository {
  constructor({ db }: DrizzleAssignmentRepositoryInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  /** `leadingOrder` sorts ahead of the usual earliest-Shift-first order. */
  private async rows({
    churchId,
    conditions,
    leadingOrder = [],
    tx,
  }: RowsInput): Promise<Assignment[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({ assignment, eventTimeBlockId: shift.eventTimeBlockId })
      .from(assignment)
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
      // Left: a deleted account's place has no Volunteer, and still is listed.
      .leftJoin(volunteer, eq(volunteer.id, assignment.volunteerId))
      .leftJoin(user, eq(user.id, volunteer.userId))
      .where(
        and(
          withChurchIsolation({ table: assignment, churchId }),
          ...conditions,
        ),
      )
      .orderBy(
        ...leadingOrder,
        asc(shift.startTime),
        asc(assignment.assignedAt),
        asc(user.name),
        asc(assignment.id),
      );
    return rows.map((row) =>
      mapAssignment({
        row: row.assignment,
        eventTimeBlockId: row.eventTimeBlockId,
      }),
    );
  }

  async create({
    churchId,
    input,
    tx,
  }: CreateAssignmentRepositoryInput): Promise<Assignment> {
    const db = getClient({ db: this.db, tx });
    if (!input.shiftId && !input.eventTimeBlockId) {
      throw new Error(
        'Assignment creation requires either shiftId or eventTimeBlockId',
      );
    }
    const requirementJoin = eq(shift.id, shiftRequirement.shiftId);
    const conditions = [
      eq(shiftRequirement.id, input.shiftRequirementId),
      eq(shiftRequirement.participationId, shift.participationId),
      withChurchIsolation({ table: shiftRequirement, churchId }),
      withChurchIsolation({ table: shift, churchId }),
    ];
    if (input.shiftId) {
      const requestedShift = eq(shift.id, input.shiftId);
      conditions.push(requestedShift);
    }
    if (input.eventTimeBlockId) {
      const requestedBlock = eq(shift.eventTimeBlockId, input.eventTimeBlockId);
      conditions.push(requestedBlock);
    }
    if (input.participationId) {
      const requestedParticipation = eq(
        shiftRequirement.participationId,
        input.participationId,
      );
      conditions.push(requestedParticipation);
    }
    const requirementPredicate = and(...conditions);
    // list-order: one requirement by id, joined to its own shift
    const [selected] = await db
      .select({ requirement: shiftRequirement, targetShift: shift })
      .from(shiftRequirement)
      .innerJoin(shift, requirementJoin)
      .where(requirementPredicate);
    if (!selected) throw new NotFoundError('Shift requirement not found');
    const { requirement, targetShift } = selected;

    const [row] = await db
      .insert(assignment)
      .values({
        ...(input.id ? { id: input.id } : {}),
        ...(input.assignedAt
          ? { assignedAt: toDate({ instant: input.assignedAt }) }
          : {}),
        churchId,
        participationId: requirement.participationId,
        shiftId: targetShift.id,
        volunteerId: input.volunteerId,
        roleId: requirement.roleId,
        shiftRequirementId: requirement.id,
        status: input.status ?? 'draft',
        reason: input.reason ?? null,
        assignedBy: input.assignedBy ?? null,
      })
      .returning();
    if (!row) throw new Error('Assignment insert failed');
    return mapAssignment({
      row,
      eventTimeBlockId: targetShift.eventTimeBlockId,
    });
  }

  async getById({
    churchId,
    assignmentId,
    tx,
    forUpdate,
  }: GetAssignmentInput): Promise<Assignment> {
    if (!isValidUuid(assignmentId))
      throw new NotFoundError(`Assignment not found: ${assignmentId}`);
    // list-order: lookup by primary key
    const query = getClient({ db: this.db, tx })
      .select({ assignment, eventTimeBlockId: shift.eventTimeBlockId })
      .from(assignment)
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .where(
        and(
          eq(assignment.id, assignmentId),
          withChurchIsolation({ table: assignment, churchId }),
        ),
      );
    const [result] = await (forUpdate
      ? query.for('update', { of: assignment })
      : query);
    if (!result)
      throw new NotFoundError(`Assignment not found: ${assignmentId}`);
    return mapAssignment({
      row: result.assignment,
      eventTimeBlockId: result.eventTimeBlockId,
    });
  }

  async findByEventTimeBlockAndVolunteer({
    churchId,
    eventTimeBlockId,
    volunteerId,
    tx,
  }: FindAssignmentByEventTimeBlockAndVolunteerInput): Promise<Assignment | null> {
    const rows = await this.rows({
      churchId,
      conditions: [
        eq(shift.eventTimeBlockId, eventTimeBlockId),
        eq(assignment.volunteerId, volunteerId),
      ],
      tx,
    });
    return rows[0] ?? null;
  }

  listByEventTimeBlock({
    churchId,
    eventTimeBlockId,
    tx,
  }: AssignmentsByEventTimeBlockInput): Promise<Assignment[]> {
    return this.rows({
      churchId,
      conditions: [eq(shift.eventTimeBlockId, eventTimeBlockId)],
      tx,
    });
  }

  async listByEvent({
    churchId,
    eventId,
    tx,
  }: AssignmentsByEventInput): Promise<Assignment[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({ assignment, eventTimeBlockId: shift.eventTimeBlockId })
      .from(assignment)
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .where(
        and(
          withChurchIsolation({ table: assignment, churchId }),
          eq(eventTimeBlock.eventId, eventId),
        ),
      )
      .orderBy(asc(shift.startTime), asc(assignment.id));
    return rows.map((row) =>
      mapAssignment({
        row: row.assignment,
        eventTimeBlockId: row.eventTimeBlockId,
      }),
    );
  }

  listByParticipation({
    churchId,
    participationId,
    tx,
  }: ListAssignmentsByParticipationInput): Promise<Assignment[]> {
    return this.rows({
      churchId,
      conditions: [eq(assignment.participationId, participationId)],
      tx,
    });
  }

  async listByParticipations({
    churchId,
    participationIds,
    assignments,
    tx,
  }: ListAssignmentsByParticipationsInput): Promise<Assignment[]> {
    if (participationIds.length === 0) return [];
    const conditions: SQL[] = [
      inArray(assignment.participationId, participationIds),
    ];
    if (assignments === 'active')
      conditions.push(inArray(assignment.status, ACTIVE_ASSIGNMENT_STATUSES));
    const askedOrder = sql.join(
      participationIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    const position = sql`array_position(array[${askedOrder}], ${assignment.participationId})`;
    return this.rows({
      churchId,
      conditions,
      leadingOrder: [asc(position)],
      tx,
    });
  }

  listByShift({
    churchId,
    shiftId,
    tx,
  }: ListAssignmentsByShiftInput): Promise<Assignment[]> {
    return this.rows({
      churchId,
      conditions: [eq(assignment.shiftId, shiftId)],
      tx,
    });
  }

  async listPublishedByVolunteer({
    churchId,
    volunteerId,
    cancelledWork,
    endingAfter,
    tx,
  }: ListPublishedAssignmentsByVolunteerInput): Promise<PublishedAssignment[]> {
    const cancelledScope = not(liveEventTimeBlock());
    const published = inArray(assignment.status, [
      ...PUBLISHED_ASSIGNMENT_STATUSES,
    ]);
    // TS twin: `isListedAssignment` (domain/services/scheduling/listed-assignment.ts).
    const cancelledWithItsScope = and(
      cancelledScope,
      eq(assignment.status, 'cancelled'),
      or(isNull(assignment.reason), eq(assignment.reason, '')),
    );
    const listed =
      cancelledWork === 'left-out'
        ? and(published, liveEventTimeBlock())
        : or(published, cancelledWithItsScope);
    const conditions = [
      withChurchIsolation({ table: assignment, churchId }),
      eq(assignment.volunteerId, volunteerId),
      eq(ministryParticipation.state, 'published'),
      shownEventTimeBlock(),
      listed,
    ];
    if (endingAfter) {
      const earliestEnd = toDate({ instant: endingAfter });
      conditions.push(gt(shift.endTime, earliestEnd));
    }
    const rows = await getClient({ db: this.db, tx })
      .select({
        assignment,
        eventTimeBlockId: shift.eventTimeBlockId,
        cancelled: sql<boolean>`${cancelledScope}`,
      })
      .from(assignment)
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, assignment.participationId),
      )
      .where(and(...conditions))
      .orderBy(asc(shift.startTime), asc(assignment.id));
    return rows.map(({ assignment: row, eventTimeBlockId, cancelled }) => ({
      assignment: mapAssignment({ row, eventTimeBlockId }),
      cancelled,
    }));
  }

  async listByVolunteers({
    churchId,
    volunteerIds,
    tx,
  }: ListAssignmentsByVolunteersInput): Promise<Assignment[]> {
    if (volunteerIds.length === 0) return [];
    return this.rows({
      churchId,
      conditions: [inArray(assignment.volunteerId, volunteerIds)],
      tx,
    });
  }

  listByVolunteerInRange({
    churchId,
    volunteerId,
    startTime,
    endTime,
    tx,
  }: ListAssignmentsByVolunteerInRangeInput): Promise<Assignment[]> {
    // Overlap, not "starts inside": catches earlier-starting Shifts and lets back-to-back ones through.
    return this.listRange({
      churchId,
      timeCondition: and(
        lt(shift.startTime, endTime),
        gt(shift.endTime, startTime),
      ) as SQL,
      volunteerId,
      tx,
    });
  }

  listByRange({
    churchId,
    startTime,
    endTime,
    tx,
  }: ListAssignmentsByRangeInput): Promise<Assignment[]> {
    return this.listRange({
      churchId,
      timeCondition: between(shift.startTime, startTime, endTime),
      tx,
    });
  }

  private async listRange({
    churchId,
    timeCondition,
    volunteerId,
    tx,
  }: ListRangeInput): Promise<Assignment[]> {
    const conditions: SQL[] = [
      withChurchIsolation({ table: assignment, churchId }),
      timeCondition,
    ];
    if (volunteerId) conditions.push(eq(assignment.volunteerId, volunteerId));
    const rows = await getClient({ db: this.db, tx })
      .select({ assignment, eventTimeBlockId: shift.eventTimeBlockId })
      .from(assignment)
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .where(and(...conditions))
      .orderBy(asc(shift.startTime), asc(assignment.id));
    return rows.map((row) =>
      mapAssignment({
        row: row.assignment,
        eventTimeBlockId: row.eventTimeBlockId,
      }),
    );
  }

  async move(input: MoveAssignmentRepositoryInput): Promise<Assignment> {
    await getClient({ db: this.db, tx: input.tx })
      .update(assignment)
      .set({ shiftRequirementId: input.shiftRequirementId })
      .where(
        and(
          eq(assignment.id, input.assignmentId),
          withChurchIsolation({ table: assignment, churchId: input.churchId }),
        ),
      );
    return this.getById(input);
  }

  async updateStatus({
    churchId,
    assignmentId,
    input,
    tx,
  }: UpdateAssignmentStatusRepositoryInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(assignment)
      .set({ status: input.status, reason: input.reason ?? null })
      .where(
        and(
          eq(assignment.id, assignmentId),
          withChurchIsolation({ table: assignment, churchId }),
        ),
      );
  }

  async countByVolunteerInRange({
    churchId,
    volunteerId,
    startTime,
    endTime,
    statusFilter,
    tx,
  }: CountAssignmentsByVolunteerInRangeInput): Promise<number> {
    const conditions: SQL[] = [
      withChurchIsolation({ table: assignment, churchId }),
      eq(assignment.volunteerId, volunteerId),
      between(shift.startTime, startTime, endTime),
    ];
    if (statusFilter?.length) {
      conditions.push(inArray(assignment.status, statusFilter));
    }
    const [result] = await getClient({ db: this.db, tx })
      .select({ cnt: count() })
      .from(assignment)
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .where(and(...conditions));
    return result?.cnt ?? 0;
  }

  async deleteByEvent({
    churchId,
    eventId,
    tx,
  }: AssignmentsByEventInput): Promise<void> {
    // list-order: ids feed the delete below; order unused
    const rows = await getClient({ db: this.db, tx })
      .select({ id: assignment.id })
      .from(assignment)
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .where(
        and(
          withChurchIsolation({ table: assignment, churchId }),
          eq(eventTimeBlock.eventId, eventId),
        ),
      );
    if (rows.length === 0) return;
    await getClient({ db: this.db, tx })
      .delete(assignment)
      .where(
        inArray(
          assignment.id,
          rows.map(({ id }) => id),
        ),
      );
  }

  async deleteById({
    churchId,
    assignmentId,
    tx,
  }: GetAssignmentInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .delete(assignment)
      .where(
        and(
          eq(assignment.id, assignmentId),
          withChurchIsolation({ table: assignment, churchId }),
        ),
      );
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
      // Left: a place whose Person deleted their account stays in the scope.
      .leftJoin(volunteer, eq(volunteer.id, assignment.volunteerId))
      .leftJoin(user, eq(user.id, volunteer.userId))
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
      volunteerId: row.volunteerId ? VolunteerId.from(row.volunteerId) : null,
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

    // The filter by Volunteer above already leaves out empty links.
    return rows.flatMap((row) =>
      row.volunteerId
        ? [
            {
              volunteerId: VolunteerId.from(row.volunteerId),
              shiftStart: fromDate({ date: row.shiftStart }),
              shiftEnd: fromDate({ date: row.shiftEnd }),
            },
          ]
        : [],
    );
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
      // Left: a place whose Person deleted their account is cancelled too.
      .leftJoin(volunteer, eq(volunteer.id, assignment.volunteerId))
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
      volunteerId: row.volunteerId ? VolunteerId.from(row.volunteerId) : null,
      userId: row.userId ? UserId.from(row.userId) : null,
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
}
