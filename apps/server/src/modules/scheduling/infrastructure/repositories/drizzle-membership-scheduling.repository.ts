import {
  assignment,
  assignmentAudit,
  availabilityCheck,
  cycle,
  event,
  eventTimeBlock,
  ministryParticipation,
  role,
  scheduleLastTold,
  sector,
  shift,
  shiftRequirement,
  swapRequest,
} from '@church/db';
import { fromDate, toDate } from '@lunalabs/time';
import { and, asc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import { AvailabilityCheckId } from '../../domain/branded-ids/availability-check-id';
import type {
  ListTransferredEndPreviewInput,
  ListUpcomingMembershipAssignmentsInput,
  MembershipSchedulingRepository,
  RestoreReopenedChecksInput,
  WithdrawMembershipChecksInput,
  WithdrawTransferredAssignmentsInput,
} from '../../domain/contracts/infrastructure/membership-scheduling.repository';
import { ACTIVE_ASSIGNMENT_STATUSES } from '../../domain/entities/assignment';
import type { UpcomingMembershipAssignment } from '../../domain/upcoming-membership-assignments';
import type {
  CutStartInput,
  DrizzleMembershipSchedulingRepositoryInput,
} from './drizzle-membership-scheduling.repository.types';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type {
  TransferredEndPreviewAssignment,
  WithdrawnMinistryAssignments,
} from '@/modules/core/domain/membership-change-facts';
import {
  getClient,
  withChurchIsolation,
} from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** The start an Assignment's "future" is read from: its event time block's or its Shift's. */
function cutStart({ cut }: CutStartInput) {
  return cut === 'shift-start' ? shift.startTime : eventTimeBlock.startTime;
}

export class DrizzleMembershipSchedulingRepository
  implements MembershipSchedulingRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleMembershipSchedulingRepositoryInput) {
    this.db = db;
  }

  async listUpcomingMembershipAssignments({
    churchId,
    volunteerId,
    ministryId,
    loss,
    at,
    tx,
  }: ListUpcomingMembershipAssignmentsInput): Promise<
    UpcomingMembershipAssignment[]
  > {
    if (loss.kind === 'roles' && loss.roleIds.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .selectDistinctOn([shift.startTime, assignment.id], {
        assignmentId: assignment.id,
        eventId: event.id,
        eventTitle: event.title,
        eventTimeBlockId: shift.eventTimeBlockId,
        shiftId: shift.id,
        shiftStart: shift.startTime,
        shiftEnd: shift.endTime,
        roleId: role.id,
        roleName: role.name,
        sectorId: sector.id,
        sectorName: sector.name,
        ministryId: ministryParticipation.ministryId,
        cycleId: event.cycleId,
      })
      .from(assignment)
      .innerJoin(
        shiftRequirement,
        eq(shiftRequirement.id, assignment.shiftRequirementId),
      )
      .innerJoin(role, eq(role.id, shiftRequirement.roleId))
      .innerJoin(sector, eq(sector.id, shiftRequirement.sectorId))
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shiftRequirement.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(
        and(
          withChurchIsolation({ table: assignment, churchId }),
          eq(assignment.volunteerId, volunteerId),
          eq(ministryParticipation.ministryId, ministryId),
          inArray(assignment.status, ACTIVE_ASSIGNMENT_STATUSES),
          ne(event.status, 'cancelled'),
          // The Event end, not the Shift's: a running Event protects its ended Shifts.
          gt(event.end, toDate({ instant: at })),
          loss.kind === 'roles'
            ? inArray(shiftRequirement.roleId, loss.roleIds)
            : undefined,
        ),
      )
      .orderBy(asc(shift.startTime), asc(assignment.id));
    return rows.map((row) => ({
      ...row,
      shiftStart: fromDate({ date: row.shiftStart }),
      shiftEnd: fromDate({ date: row.shiftEnd }),
    }));
  }

  async withdrawMembershipChecks({
    churchId,
    membershipId,
    withdrawnAt,
    tx,
  }: WithdrawMembershipChecksInput): Promise<AvailabilityCheckId[]> {
    const db = getClient({ db: this.db, tx });
    // A confirmed check is withdrawn too: its answers could still be edited.
    const withdrawn = await db
      .update(availabilityCheck)
      .set({ withdrawnAt })
      .where(
        and(
          eq(availabilityCheck.ministryMembershipId, membershipId),
          withChurchIsolation({ table: availabilityCheck, churchId }),
          isNull(availabilityCheck.withdrawnAt),
          inArray(
            availabilityCheck.cycleId,
            db
              .select({ id: cycle.id })
              .from(cycle)
              .where(
                and(
                  withChurchIsolation({ table: cycle, churchId }),
                  ne(cycle.state, 'past'),
                ),
              ),
          ),
        ),
      )
      .returning({ id: availabilityCheck.id });
    return withdrawn.map((row) => AvailabilityCheckId.from(row.id));
  }

  async restoreReopenedChecks({
    churchId,
    membershipId,
    checks,
    changedAt,
    tx,
  }: RestoreReopenedChecksInput): Promise<string[]> {
    const db = getClient({ db: this.db, tx });
    const restored: string[] = [];
    for (const moved of checks) {
      const [row] = await db
        .update(availabilityCheck)
        .set({
          ministryMembershipId: moved.fromMinistryMembershipId,
          withdrawnAt: changedAt,
        })
        .where(
          and(
            withChurchIsolation({ table: availabilityCheck, churchId }),
            eq(availabilityCheck.id, moved.checkId),
            eq(availabilityCheck.ministryMembershipId, membershipId),
          ),
        )
        .returning({ id: availabilityCheck.id });
      if (row) restored.push(row.id);
    }
    // list-order: the restored ids are audited sorted, as before the extension point
    return restored.sort();
  }

  async withdrawTransferredAssignments({
    churchId,
    volunteerId,
    actorId,
    correlationId,
    reason,
    cut,
    withdrawnAt,
    tx,
  }: WithdrawTransferredAssignmentsInput): Promise<
    WithdrawnMinistryAssignments[]
  > {
    const db = getClient({ db: this.db, tx });
    const startsAt = cutStart({ cut });
    // list-order: ids feed the cancellation and the per-Ministry order of first appearance
    const futureAssignments = await db
      .select({
        id: assignment.id,
        ministryId: ministryParticipation.ministryId,
      })
      .from(assignment)
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shift.participationId),
      )
      .where(
        and(
          eq(assignment.volunteerId, volunteerId),
          inArray(assignment.status, ACTIVE_ASSIGNMENT_STATUSES),
          gt(startsAt, withdrawnAt),
        ),
      );
    const withdrawnAssignmentIds = futureAssignments.map(({ id }) => id);
    if (withdrawnAssignmentIds.length === 0) return [];
    await db
      .update(assignment)
      .set({ status: 'cancelled', reason })
      .where(inArray(assignment.id, withdrawnAssignmentIds));
    await db.insert(assignmentAudit).values(
      withdrawnAssignmentIds.map((assignmentId) => ({
        churchId,
        assignmentId,
        actorId,
        action: 'status_change' as const,
        reason,
        correlationId,
        timestamp: withdrawnAt,
      })),
    );
    // Their open Swap requests end as covered (no N8) and the last-told
    // snapshots forget the withdrawn Assignments, so the leader's swap queue
    // and the next schedule send hold nothing for them.
    await db
      .update(swapRequest)
      .set({ status: 'covered', closedBy: actorId, closedAt: withdrawnAt })
      .where(
        and(
          eq(swapRequest.churchId, churchId),
          eq(swapRequest.status, 'open'),
          inArray(swapRequest.assignmentId, withdrawnAssignmentIds),
        ),
      );
    const withdrawn = sql`entry.value ->> 'assignmentId' in (${sql.join(
      withdrawnAssignmentIds.map((id) => sql`${id}`),
      sql`, `,
    )})`;
    await db
      .update(scheduleLastTold)
      .set({
        assignments: sql`coalesce((
          select jsonb_agg(entry.value order by entry.position)
          from jsonb_array_elements(${scheduleLastTold.assignments})
            with ordinality as entry(value, position)
          where not (${withdrawn})
        ), '[]'::jsonb)`,
      })
      .where(
        and(
          eq(scheduleLastTold.churchId, churchId),
          eq(scheduleLastTold.volunteerId, volunteerId),
        ),
      );

    // The cancelled Assignment keeps its Shift and requirement, so the actual
    // Shift bounds and Sector stay readable for the transfer digests.
    const lines = await db
      .select({
        ministryId: ministryParticipation.ministryId,
        startsAt: shift.startTime,
        endsAt: shift.endTime,
        eventTitle: event.title,
        roleName: role.name,
        sectorName: sector.name,
      })
      .from(assignment)
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shift.participationId),
      )
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
      .innerJoin(role, eq(role.id, assignment.roleId))
      .innerJoin(
        shiftRequirement,
        eq(shiftRequirement.id, assignment.shiftRequirementId),
      )
      .innerJoin(sector, eq(sector.id, shiftRequirement.sectorId))
      .where(inArray(assignment.id, withdrawnAssignmentIds))
      .orderBy(asc(shift.startTime), asc(shift.id));
    const byMinistry = new Map<string, WithdrawnMinistryAssignments>(
      futureAssignments.map(({ ministryId }) => [
        ministryId,
        { ministryId: MinistryId.from(ministryId), assignments: [] },
      ]),
    );
    for (const { ministryId, startsAt, endsAt, ...names } of lines) {
      byMinistry.get(ministryId)?.assignments.push({
        ...names,
        startsAt: fromDate({ date: startsAt }),
        endsAt: fromDate({ date: endsAt }),
      });
    }
    return [...byMinistry.values()];
  }

  listTransferredEndPreview({
    volunteerId,
    cut,
    at,
  }: ListTransferredEndPreviewInput): Promise<
    TransferredEndPreviewAssignment[]
  > {
    return getClient({ db: this.db })
      .select({
        assignmentId: assignment.id,
        eventName: event.title,
        eventTimeBlockStart: eventTimeBlock.startTime,
        shiftStart: shift.startTime,
        roleName: role.name,
      })
      .from(assignment)
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
      .innerJoin(role, eq(role.id, assignment.roleId))
      .where(
        and(
          eq(assignment.volunteerId, volunteerId),
          inArray(assignment.status, ACTIVE_ASSIGNMENT_STATUSES),
          gt(cutStart({ cut }), at),
        ),
      )
      .orderBy(
        asc(eventTimeBlock.startTime),
        asc(eventTimeBlock.id),
        asc(shift.startTime),
        asc(assignment.id),
      );
  }
}
