import {
  assignment,
  assignmentAudit,
  assignmentProposalApplication,
  ministryMembership,
  swapRequest,
  volunteer,
} from '@church/db';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type {
  DeletedPersonMinistry,
  DeletedPersonVolunteer,
  EraseSchedulingLinksInput,
  SchedulingAccountDeletionRepository,
  SchedulingChurchInput,
  SchedulingDeletionPersonInput,
} from '../../domain/contracts/infrastructure/scheduling-account-deletion.repository';
import type { DrizzleSchedulingAccountDeletionRepositoryInput } from './drizzle-scheduling-account-deletion.repository.types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import { logName } from '@/modules/core/infrastructure/repositories/log-name';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** Scheduling's share of an Account deletion, by its marks. */
export class DrizzleSchedulingAccountDeletionRepository
  implements SchedulingAccountDeletionRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleSchedulingAccountDeletionRepositoryInput) {
    this.db = db;
  }

  async listVolunteers({
    userId,
    churchIds,
    tx,
  }: SchedulingDeletionPersonInput): Promise<DeletedPersonVolunteer[]> {
    if (churchIds.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .select({ churchId: volunteer.churchId, volunteerId: volunteer.id })
      .from(volunteer)
      .where(
        and(
          eq(volunteer.userId, userId),
          inArray(volunteer.churchId, churchIds),
        ),
      )
      .orderBy(asc(volunteer.churchId), asc(volunteer.id));
    return rows.map((row) => ({
      churchId: ChurchId.from(row.churchId),
      volunteerId: VolunteerId.from(row.volunteerId),
    }));
  }

  async listMinistries({
    userId,
    churchIds,
    tx,
  }: SchedulingDeletionPersonInput): Promise<DeletedPersonMinistry[]> {
    if (churchIds.length === 0) return [];
    // list-order: DISTINCT rows ordered by every selected column, the Ministry's id last
    const rows = await getClient({ db: this.db, tx })
      .selectDistinct({
        churchId: ministryMembership.churchId,
        ministryId: ministryMembership.ministryId,
      })
      .from(ministryMembership)
      .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
      .where(
        and(
          eq(volunteer.userId, userId),
          inArray(ministryMembership.churchId, churchIds),
        ),
      )
      .orderBy(
        asc(ministryMembership.churchId),
        asc(ministryMembership.ministryId),
      );
    return rows.map((row) => ({
      churchId: ChurchId.from(row.churchId),
      ministryId: MinistryId.from(row.ministryId),
    }));
  }

  async eraseLinks({
    userId,
    name,
    at,
    tx,
  }: EraseSchedulingLinksInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    const theirVolunteers = db
      .select({ id: volunteer.id })
      .from(volunteer)
      .where(eq(volunteer.userId, userId));
    const theirIds = sql`array(select ${volunteer.id}::text from ${volunteer} where ${volunteer.userId} = ${userId}) || array[${userId}::text]`;

    // Undo data that would put them back, or that names them, is dropped: that undo is refused.
    await db
      .update(swapRequest)
      // The undo window closes with it, so the undo is refused as an ended window.
      .set({ coverRestore: null, undoKey: null, undoEndsAt: null })
      .where(
        sql`${swapRequest.coverRestore} is not null and exists (
          select 1 from unnest(${theirIds}) as their(id)
          where strpos(${swapRequest.coverRestore}::text, their.id) > 0
        )`,
      );
    await db
      .update(assignmentProposalApplication)
      .set({
        additions: sql`coalesce((
          select jsonb_agg(item) from jsonb_array_elements(${assignmentProposalApplication.additions}) as item
          where not coalesce(item ->> 'volunteerId' = any(${theirIds}), false)
        ), '[]'::jsonb)`,
      })
      .where(
        sql`exists (
          select 1 from jsonb_array_elements(${assignmentProposalApplication.additions}) as item
          where item ->> 'volunteerId' = any(${theirIds})
        )`,
      );
    await db
      .update(assignment)
      .set({ volunteerId: null })
      .where(inArray(assignment.volunteerId, theirVolunteers));
    await db
      .update(assignmentAudit)
      .set({
        actorId: null,
        actorName: logName({ timestamp: assignmentAudit.timestamp, name, at }),
      })
      .where(eq(assignmentAudit.actorId, userId));
  }

  async deleteChurchAssignments({
    churchId,
    tx,
  }: SchedulingChurchInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .delete(assignment)
      .where(eq(assignment.churchId, churchId));
  }
}
