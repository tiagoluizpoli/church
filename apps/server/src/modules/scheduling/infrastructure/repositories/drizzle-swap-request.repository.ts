import {
  assignment,
  event,
  ministryParticipation,
  role,
  sector,
  shift,
  shiftRequirement,
  swapRequest,
  user,
  volunteer,
} from '@church/db';
import { fromDate, type Instant, now, nowAsDate, toDate } from '@lunalabs/time';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AssignmentId } from '../../domain/branded-ids/assignment-id';
import type { ShiftId } from '../../domain/branded-ids/shift-id';
import type { SwapRequestId } from '../../domain/branded-ids/swap-request-id';
import type {
  CloseOpenSwapRequestByIdInput,
  CloseOpenSwapRequestInput,
  CreateSwapRequestInput,
  FindOpenSwapRequestInput,
  FindSwapRequestByIdInput,
  FindSwapRequestForLeaderInput,
  LeaderSwapRequestReadRow,
  LeaderSwapRequestRow,
  ListAnswerableSwapRequestIdsInput,
  ListLeaderSwapRequestsInput,
  ListOpenAssignmentIdsInput,
  ListReplacementAssignmentIdsInput,
  MarkSwapRequestReplacementInput,
  ReopenUndoneSwapRequestInput,
  ReplacementAssignmentInput,
  ReplacementCoverRow,
  SetSwapRequestMarkInput,
  SwapRequestRepository,
} from '../../domain/contracts/infrastructure/swap-request.repository';
import type {
  SwapRequest,
  SwapRequestStatus,
} from '../../domain/entities/swap-request';
import { SwapRequestAlreadyOpenError } from '../../domain/errors/swap-request';
import { mapSwapRequest } from '../mappers/swap-request.mapper';
import type {
  CloseOpenWhereInput,
  DrizzleSwapRequestRepositoryInput,
} from './drizzle-swap-request.repository.types';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { SectorId } from '@/modules/core/domain/branded-ids/sector-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import {
  getClient,
  withChurchIsolation,
} from '@/modules/core/infrastructure/repositories/helpers';
import { isUniqueViolation } from '@/modules/core/infrastructure/repositories/unique-violation';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const OPEN_INDEX = 'swap_request_open_assignment_idx';
const looker = alias(user, 'looker');
const earlier = alias(swapRequest, 'earlier');
const raiser = alias(user, 'raiser');
const closer = alias(user, 'closer');
const replacement = alias(user, 'replacement');

/** A covered request whose undo window, if any, has ended: its Replacement has been told. */
function toldCover() {
  return and(
    eq(swapRequest.status, 'covered'),
    or(
      isNull(swapRequest.undoEndsAt),
      lte(swapRequest.undoEndsAt, toDate({ instant: now() })),
    ),
  );
}

export class DrizzleSwapRequestRepository implements SwapRequestRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleSwapRequestRepositoryInput) {
    this.db = db;
  }

  async create({ swapRequest: request, spot, tx }: CreateSwapRequestInput) {
    try {
      await getClient({ db: this.db, tx })
        .insert(swapRequest)
        .values({
          id: request.id,
          churchId: request.churchId,
          assignmentId: request.assignmentId,
          status: request.status,
          note: request.note ?? null,
          raisedBy: request.raisedBy,
          raisedAt: toDate({ instant: request.raisedAt }),
          ...spot,
        });
    } catch (error) {
      if (isUniqueViolation({ error, constraint: OPEN_INDEX })) {
        throw new SwapRequestAlreadyOpenError();
      }
      throw error;
    }
  }

  async listForLeader({
    churchId,
    ministryId,
    cycleId,
    status,
  }: ListLeaderSwapRequestsInput): Promise<LeaderSwapRequestRow[]> {
    const at = nowAsDate();
    // As isSwapRequestExpired: a stored-open request whose Shift started reads as expired.
    const statusFilter =
      status === 'open'
        ? and(eq(swapRequest.status, 'open'), gt(shift.startTime, at))
        : status === 'expired'
          ? or(eq(swapRequest.status, 'expired'), lte(shift.startTime, at))
          : undefined;
    const rows = await this.db
      .select({
        request: swapRequest,
        cycleId: event.cycleId,
        volunteerName: user.name,
        eventTitle: event.title,
        roleName: role.name,
        sectorName: sector.name,
        startsAt: shift.startTime,
        endsAt: shift.endTime,
        lookerName: looker.name,
        earlierKeptAt: sql<Date | null>`(
          select max(${earlier.closedAt}) from ${swapRequest} as ${sql.identifier('earlier')}
          where ${earlier.assignmentId} = ${swapRequest.assignmentId}
            and ${earlier.status} = 'kept'
            and ${earlier.raisedAt} < ${swapRequest.raisedAt}
        )`.mapWith(earlier.closedAt),
      })
      .from(swapRequest)
      .innerJoin(assignment, eq(assignment.id, swapRequest.assignmentId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, assignment.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .innerJoin(
        shiftRequirement,
        eq(shiftRequirement.id, assignment.shiftRequirementId),
      )
      .innerJoin(sector, eq(sector.id, shiftRequirement.sectorId))
      .innerJoin(role, eq(role.id, assignment.roleId))
      // Left: a place whose Person deleted their account keeps its request.
      .leftJoin(volunteer, eq(volunteer.id, assignment.volunteerId))
      .leftJoin(user, eq(user.id, volunteer.userId))
      .leftJoin(looker, eq(looker.id, swapRequest.lookingBy))
      .where(
        and(
          withChurchIsolation({ table: swapRequest, churchId }),
          eq(ministryParticipation.ministryId, ministryId),
          cycleId ? eq(event.cycleId, cycleId) : undefined,
          inArray(swapRequest.status, ['open', 'expired']),
          statusFilter,
          // A request stays listed (as expired) only until its Shift ends.
          gt(shift.endTime, at),
        ),
      )
      .orderBy(
        asc(shift.startTime),
        asc(swapRequest.raisedAt),
        asc(swapRequest.id),
      );
    return rows.map(({ request, lookerName, earlierKeptAt, ...facts }) => ({
      id: request.id as SwapRequestId,
      assignmentId: request.assignmentId as AssignmentId,
      status: request.status as 'open' | 'expired',
      note: request.note ?? undefined,
      raisedAt: fromDate({ date: request.raisedAt }),
      cycleId: facts.cycleId as CycleId,
      volunteerName: facts.volunteerName,
      eventTitle: facts.eventTitle,
      roleName: facts.roleName,
      sectorName: facts.sectorName,
      startsAt: fromDate({ date: facts.startsAt }),
      endsAt: fromDate({ date: facts.endsAt }),
      // A mark whose leader deleted their account keeps its time without them.
      looking: request.lookingSince
        ? {
            userId: request.lookingBy as UserId | null,
            name: request.lookingBy ? lookerName : null,
            since: fromDate({ date: request.lookingSince }),
            shared: request.lookingShared,
          }
        : undefined,
      earlierKeptAt: earlierKeptAt
        ? fromDate({ date: earlierKeptAt })
        : undefined,
    }));
  }

  async findForLeader({
    churchId,
    ministryId,
    swapRequestId,
  }: FindSwapRequestForLeaderInput): Promise<LeaderSwapRequestReadRow | null> {
    // list-order: one request by primary key
    const [row] = await this.db
      .select({
        request: swapRequest,
        volunteerName: raiser.name,
        closedByName: closer.name,
        replacementName: replacement.name,
        eventTitle: event.title,
        roleName: role.name,
        sectorName: sector.name,
        startsAt: shift.startTime,
        endsAt: shift.endTime,
      })
      .from(swapRequest)
      .innerJoin(shift, eq(shift.id, swapRequest.shiftId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shift.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(role, eq(role.id, swapRequest.roleId))
      .innerJoin(sector, eq(sector.id, swapRequest.sectorId))
      .innerJoin(raiser, eq(raiser.id, swapRequest.raisedBy))
      .leftJoin(closer, eq(closer.id, swapRequest.closedBy))
      .leftJoin(volunteer, eq(volunteer.id, swapRequest.replacementVolunteerId))
      .leftJoin(replacement, eq(replacement.id, volunteer.userId))
      .where(
        and(
          withChurchIsolation({ table: swapRequest, churchId }),
          eq(swapRequest.id, swapRequestId),
          eq(ministryParticipation.ministryId, ministryId),
        ),
      );
    if (!row) return null;
    const { request } = row;
    // Every close but an expiry records who did it, and a cover its new
    // Assignment: an empty link there is a Person who deleted their account.
    const closerDeleted =
      request.closedAt !== null &&
      request.closedBy === null &&
      request.status !== 'expired';
    const replacementDeleted =
      request.replacementVolunteerId === null &&
      request.replacementAssignmentId !== null;
    return {
      id: request.id as SwapRequestId,
      status: request.status as SwapRequestStatus,
      note: request.note ?? undefined,
      reply: request.reply ?? undefined,
      placedMessage: request.placedMessage ?? undefined,
      raisedAt: fromDate({ date: request.raisedAt }),
      closedAt: request.closedAt
        ? fromDate({ date: request.closedAt })
        : undefined,
      volunteerName: row.volunteerName,
      replacementName:
        row.replacementName ?? (replacementDeleted ? null : undefined),
      closedByName: row.closedByName ?? (closerDeleted ? null : undefined),
      eventTitle: row.eventTitle,
      roleName: row.roleName,
      sectorName: row.sectorName,
      shiftId: request.shiftId as ShiftId,
      roleId: request.roleId as RoleId,
      sectorId: request.sectorId as SectorId,
      startsAt: fromDate({ date: row.startsAt }),
      endsAt: fromDate({ date: row.endsAt }),
    };
  }

  async setMarkIfOpen({
    churchId,
    swapRequestId,
    userId,
    shared,
    tx,
  }: SetSwapRequestMarkInput): Promise<boolean> {
    const marked = await getClient({ db: this.db, tx })
      .update(swapRequest)
      .set({
        lookingBy: userId,
        lookingSince: nowAsDate(),
        // Absent: a fresh mark starts unshared, a takeover keeps the current choice.
        lookingShared:
          shared ??
          sql<boolean>`${swapRequest.lookingBy} is not null and ${swapRequest.lookingShared}`,
      })
      .where(
        and(
          withChurchIsolation({ table: swapRequest, churchId }),
          eq(swapRequest.id, swapRequestId),
          eq(swapRequest.status, 'open'),
        ),
      )
      .returning({ id: swapRequest.id });
    return marked.length > 0;
  }

  async clearOwnMarkIfOpen({
    churchId,
    swapRequestId,
    userId,
    tx,
  }: SetSwapRequestMarkInput): Promise<boolean> {
    const client = getClient({ db: this.db, tx });
    const open = and(
      withChurchIsolation({ table: swapRequest, churchId }),
      eq(swapRequest.id, swapRequestId),
      eq(swapRequest.status, 'open'),
    );
    await client
      .update(swapRequest)
      .set({ lookingBy: null, lookingSince: null, lookingShared: false })
      .where(and(open, eq(swapRequest.lookingBy, userId)));
    // list-order: one request by primary key
    const [still] = await client
      .select({ id: swapRequest.id })
      .from(swapRequest)
      .where(open);
    return Boolean(still);
  }

  async findOpenByAssignment({
    churchId,
    assignmentId,
    tx,
  }: FindOpenSwapRequestInput): Promise<SwapRequest | null> {
    // list-order: one open request per assignment (unique index)
    const [row] = await getClient({ db: this.db, tx })
      .select()
      .from(swapRequest)
      .where(
        and(
          withChurchIsolation({ table: swapRequest, churchId }),
          eq(swapRequest.assignmentId, assignmentId),
          eq(swapRequest.status, 'open'),
        ),
      );
    return row ? mapSwapRequest({ row }) : null;
  }

  async listAnswerableIds({
    churchId,
    swapRequestIds,
  }: ListAnswerableSwapRequestIdsInput): Promise<SwapRequestId[]> {
    const rows = await this.db
      .select({ id: swapRequest.id })
      .from(swapRequest)
      .innerJoin(assignment, eq(assignment.id, swapRequest.assignmentId))
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .where(
        and(
          withChurchIsolation({ table: swapRequest, churchId }),
          inArray(swapRequest.id, swapRequestIds),
          eq(swapRequest.status, 'open'),
          gt(shift.startTime, nowAsDate()),
        ),
      )
      .orderBy(asc(swapRequest.id));
    return rows.map(({ id }) => id as SwapRequestId);
  }

  async findById({
    churchId,
    swapRequestId,
    tx,
  }: FindSwapRequestByIdInput): Promise<SwapRequest | null> {
    // list-order: one request by primary key
    const [row] = await getClient({ db: this.db, tx })
      .select()
      .from(swapRequest)
      .where(
        and(
          withChurchIsolation({ table: swapRequest, churchId }),
          eq(swapRequest.id, swapRequestId),
        ),
      );
    return row ? mapSwapRequest({ row }) : null;
  }

  async closeOpenById({
    churchId,
    swapRequestId,
    status,
    closedBy,
    reply,
    undo,
    cover,
    tx,
  }: CloseOpenSwapRequestByIdInput): Promise<boolean> {
    return this.closeOpenWhere({
      churchId,
      match: eq(swapRequest.id, swapRequestId),
      values: {
        status,
        closedBy,
        reply: reply ?? null,
        undoKey: undo?.undoKey ?? null,
        undoEndsAt: undo ? toDate({ instant: undo.endsAt }) : null,
        placedMessage: cover?.placedMessage ?? null,
        replacementVolunteerId: cover?.replacementVolunteerId ?? null,
        coverRestore: cover?.restore ?? null,
      },
      tx,
    });
  }

  async reopenUndone({
    churchId,
    swapRequestId,
    undoKey,
    tx,
  }: ReopenUndoneSwapRequestInput): Promise<boolean> {
    try {
      const reopened = await getClient({ db: this.db, tx })
        .update(swapRequest)
        .set({
          status: 'open',
          reply: null,
          closedBy: null,
          closedAt: null,
          undoKey: null,
          undoEndsAt: null,
          placedMessage: null,
          replacementVolunteerId: null,
          replacementAssignmentId: null,
          coverRestore: null,
        })
        .where(
          and(
            withChurchIsolation({ table: swapRequest, churchId }),
            eq(swapRequest.id, swapRequestId),
            eq(swapRequest.undoKey, undoKey),
          ),
        )
        .returning({ id: swapRequest.id });
      return reopened.length > 0;
    } catch (error) {
      if (isUniqueViolation({ error, constraint: OPEN_INDEX })) {
        throw new SwapRequestAlreadyOpenError();
      }
      throw error;
    }
  }

  async findLatestByAssignment({
    churchId,
    assignmentId,
    tx,
  }: FindOpenSwapRequestInput): Promise<SwapRequest | null> {
    const [row] = await getClient({ db: this.db, tx })
      .select()
      .from(swapRequest)
      .where(
        and(
          withChurchIsolation({ table: swapRequest, churchId }),
          eq(swapRequest.assignmentId, assignmentId),
        ),
      )
      .orderBy(desc(swapRequest.raisedAt), desc(swapRequest.id))
      .limit(1);
    return row ? mapSwapRequest({ row }) : null;
  }

  async findLatestKeptAt({
    churchId,
    assignmentId,
    tx,
  }: FindOpenSwapRequestInput): Promise<Instant | null> {
    const [row] = await getClient({ db: this.db, tx })
      .select({ closedAt: swapRequest.closedAt })
      .from(swapRequest)
      .where(
        and(
          withChurchIsolation({ table: swapRequest, churchId }),
          eq(swapRequest.assignmentId, assignmentId),
          eq(swapRequest.status, 'kept'),
          // Not told yet: a keep still in its undo window.
          or(
            isNull(swapRequest.undoEndsAt),
            lte(swapRequest.undoEndsAt, toDate({ instant: now() })),
          ),
        ),
      )
      .orderBy(desc(swapRequest.closedAt), desc(swapRequest.id))
      .limit(1);
    return row?.closedAt ? fromDate({ date: row.closedAt }) : null;
  }

  async listOpenAssignmentIds({
    churchId,
    assignmentIds,
  }: ListOpenAssignmentIdsInput) {
    if (assignmentIds.length === 0) return [];
    // list-order: the caller reads the ids into a Set
    const rows = await getClient({ db: this.db })
      .select({ assignmentId: swapRequest.assignmentId })
      .from(swapRequest)
      .where(
        and(
          withChurchIsolation({ table: swapRequest, churchId }),
          inArray(swapRequest.assignmentId, assignmentIds),
          eq(swapRequest.status, 'open'),
        ),
      );
    return rows.map((row) => row.assignmentId as AssignmentId);
  }

  async listReplacementAssignmentIds({
    churchId,
    assignmentIds,
  }: ListReplacementAssignmentIdsInput) {
    if (assignmentIds.length === 0) return [];
    // list-order: the caller reads the ids into a Set
    const rows = await getClient({ db: this.db })
      .select({ assignmentId: swapRequest.replacementAssignmentId })
      .from(swapRequest)
      .where(
        and(
          withChurchIsolation({ table: swapRequest, churchId }),
          inArray(swapRequest.replacementAssignmentId, assignmentIds),
          toldCover(),
        ),
      );
    return rows.map((row) => row.assignmentId as AssignmentId);
  }

  async findReplacementCover({
    churchId,
    assignmentId,
    tx,
  }: ReplacementAssignmentInput): Promise<ReplacementCoverRow | null> {
    const [row] = await getClient({ db: this.db, tx })
      .select({
        arrangedByName: closer.name,
        placedMessage: swapRequest.placedMessage,
      })
      .from(swapRequest)
      .leftJoin(closer, eq(closer.id, swapRequest.closedBy))
      .where(
        and(
          withChurchIsolation({ table: swapRequest, churchId }),
          eq(swapRequest.replacementAssignmentId, assignmentId),
          toldCover(),
        ),
      )
      .orderBy(desc(swapRequest.closedAt), desc(swapRequest.id))
      .limit(1);
    return row ?? null;
  }

  async markReplacement({
    churchId,
    swapRequestId,
    assignmentId,
    tx,
  }: MarkSwapRequestReplacementInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(swapRequest)
      .set({ replacementAssignmentId: assignmentId })
      .where(
        and(
          withChurchIsolation({ table: swapRequest, churchId }),
          eq(swapRequest.id, swapRequestId),
        ),
      );
  }

  async clearReplacement({
    churchId,
    assignmentId,
    tx,
  }: ReplacementAssignmentInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(swapRequest)
      .set({ replacementAssignmentId: null })
      .where(
        and(
          withChurchIsolation({ table: swapRequest, churchId }),
          eq(swapRequest.replacementAssignmentId, assignmentId),
        ),
      );
  }

  async closeOpenByAssignment({
    churchId,
    assignmentId,
    status,
    closedBy,
    tx,
  }: CloseOpenSwapRequestInput): Promise<boolean> {
    return this.closeOpenWhere({
      churchId,
      match: eq(swapRequest.assignmentId, assignmentId),
      values: { status, closedBy: closedBy ?? null },
      tx,
    });
  }

  /** The one conditional close: only a still-`open` match transitions, so a concurrent close wins once. */
  private async closeOpenWhere({
    churchId,
    match,
    values,
    tx,
  }: CloseOpenWhereInput): Promise<boolean> {
    const closed = await getClient({ db: this.db, tx })
      .update(swapRequest)
      .set({ ...values, closedAt: toDate({ instant: now() }) })
      .where(
        and(
          withChurchIsolation({ table: swapRequest, churchId }),
          match,
          eq(swapRequest.status, 'open'),
        ),
      )
      .returning({ id: swapRequest.id });
    return closed.length > 0;
  }
}
