import {
  assignment,
  availabilityCheck,
  cycle,
  event,
  ministryParticipation,
  role,
  sector,
  shift,
  shiftRequirement,
} from '@church/db';
import { fromDate, toDate } from '@lunalabs/time';
import { and, asc, eq, gt, inArray, isNull, ne } from 'drizzle-orm';
import { AvailabilityCheckId } from '../../domain/branded-ids';
import type {
  ListUpcomingMembershipAssignmentsInput,
  MembershipSchedulingRepository,
  RestoreReopenedChecksInput,
  WithdrawMembershipChecksInput,
} from '../../domain/contracts/infrastructure/membership-scheduling.repository';
import { ACTIVE_ASSIGNMENT_STATUSES } from '../../domain/entities/assignment';
import type { UpcomingMembershipAssignment } from '../../domain/upcoming-membership-assignments';
import type { AnyDrizzleDb } from './drizzle-db.types';
import type { DrizzleMembershipSchedulingRepositoryInput } from './drizzle-membership-scheduling.repository.types';
import { getClient, withChurchIsolation } from './helpers';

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
    return restored.sort();
  }
}
