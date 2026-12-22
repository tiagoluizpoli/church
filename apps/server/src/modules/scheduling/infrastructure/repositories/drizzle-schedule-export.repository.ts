import {
  actuallyServes,
  assignment,
  church,
  cycle,
  event,
  eventTimeBlock,
  ministry,
  ministryParticipation,
  role,
  sector,
  shift,
  shiftRequirement,
  user,
  volunteer,
} from '@church/db';
import { fromDateColumn } from '@lunalabs/time';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import type {
  ScheduleExportFacts,
  ScheduleExportRepository,
  ScheduleExportRow,
  ScheduleExportRowsInput,
  ScheduleExportScopeInput,
} from '../../domain/contracts/infrastructure/schedule-export.repository';
import type { DrizzleScheduleExportRepositoryInput } from './drizzle-schedule-export.repository.types';
import {
  actuallyServesOfParticipation,
  eventTimeBlockServedByParticipation,
} from './participation-actually-serves';
import {
  getClient,
  isValidUuid,
  withChurchIsolation,
} from '@/modules/core/infrastructure/repositories/helpers';
import { shownEventTimeBlock } from '@/modules/core/infrastructure/repositories/live-event-time-block';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/**
 * The export read (#1243): its own queries, not the builder's or the
 * Volunteer's, so cancelled scopes stay and nothing is written.
 */
export class DrizzleScheduleExportRepository
  implements ScheduleExportRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleScheduleExportRepositoryInput) {
    this.db = db;
  }

  async findSchedule(
    input: ScheduleExportScopeInput,
  ): Promise<ScheduleExportFacts | null> {
    if (!isValidUuid(input.ministryId) || !isValidUuid(input.cycleId)) {
      return null;
    }
    const db = getClient({ db: this.db, tx: input.tx });
    // list-order: one row, an aggregate grouped by the given Ministry and Cycle
    const [row] = await db
      .select({
        ministryName: ministry.name,
        cycleName: cycle.name,
        cycleStartDate: cycle.startDate,
        cycleEndDate: cycle.endDate,
        timeZone: church.timezone,
        logoKey: church.logoKey,
        accentColor: church.accentColor,
        published: sql<boolean>`bool_or(${ministryParticipation.state} = 'published')`,
        changedAt:
          sql<Date>`max(greatest(${ministryParticipation.updatedAt}, ${event.updatedAt}))`.mapWith(
            event.updatedAt,
          ),
      })
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(cycle, eq(cycle.id, event.cycleId))
      .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
      .innerJoin(church, eq(church.id, ministryParticipation.churchId))
      .where(
        and(
          withChurchIsolation({
            table: ministryParticipation,
            churchId: input.churchId,
          }),
          eq(ministryParticipation.ministryId, input.ministryId),
          eq(event.cycleId, input.cycleId),
        ),
      )
      .groupBy(ministry.id, cycle.id, church.id);
    if (!row) return null;
    return {
      ...row,
      cycleStartDate: fromDateColumn({ date: row.cycleStartDate }),
      cycleEndDate: fromDateColumn({ date: row.cycleEndDate }),
    };
  }

  async listRows(input: ScheduleExportRowsInput): Promise<ScheduleExportRow[]> {
    const db = getClient({ db: this.db, tx: input.tx });
    return db
      .select({
        eventId: event.id,
        eventTitle: event.title,
        eventStart: event.start,
        eventEnd: event.end,
        eventCancelled: sql<boolean>`${event.status} = 'cancelled'`,
        eventTemplateId: event.sourceTemplateId,
        blockId: eventTimeBlock.id,
        blockLabel: eventTimeBlock.label,
        blockCancelled: sql<boolean>`${eventTimeBlock.status} = 'cancelled'`,
        shiftId: shift.id,
        shiftLabel: shift.label,
        shiftStart: shift.startTime,
        shiftEnd: shift.endTime,
        requirementId: shiftRequirement.id,
        sectorId: sector.id,
        sectorName: sector.name,
        roleId: role.id,
        roleName: role.name,
        peopleNeeded: shiftRequirement.peopleNeeded,
        assignmentId: assignment.id,
        volunteerId: volunteer.id,
        volunteerName: user.name,
      })
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(actuallyServes, actuallyServesOfParticipation())
      .innerJoin(eventTimeBlock, eventTimeBlockServedByParticipation())
      .leftJoin(
        shift,
        and(
          eq(shift.participationId, ministryParticipation.id),
          eq(shift.eventTimeBlockId, eventTimeBlock.id),
        ),
      )
      .leftJoin(shiftRequirement, eq(shiftRequirement.shiftId, shift.id))
      .leftJoin(sector, eq(sector.id, shiftRequirement.sectorId))
      .leftJoin(role, eq(role.id, shiftRequirement.roleId))
      .leftJoin(
        assignment,
        and(
          eq(assignment.shiftRequirementId, shiftRequirement.id),
          ne(assignment.status, 'cancelled'),
        ),
      )
      .leftJoin(volunteer, eq(volunteer.id, assignment.volunteerId))
      .leftJoin(user, eq(user.id, volunteer.userId))
      .where(
        and(
          withChurchIsolation({
            table: ministryParticipation,
            churchId: input.churchId,
          }),
          eq(ministryParticipation.ministryId, input.ministryId),
          eq(event.cycleId, input.cycleId),
          // An Event belongs to the range by its Church-local start day.
          sql`(${event.start} at time zone ${input.timeZone})::date between ${input.from}::date and ${input.to}::date`,
          shownEventTimeBlock(),
        ),
      )
      .orderBy(
        asc(event.start),
        asc(event.id),
        asc(eventTimeBlock.startTime),
        asc(eventTimeBlock.id),
        asc(shift.startTime),
        asc(shift.id),
        asc(sql`lower(${sector.name})`),
        asc(sector.id),
        asc(sql`lower(${role.name})`),
        asc(role.id),
        // A place whose Person deleted their account has no name: Postgres
        // puts it after the named ones, the id breaking ties.
        asc(sql`lower(${user.name})`),
        asc(assignment.id),
      );
  }

  async listSectorIds(input: ScheduleExportScopeInput): Promise<string[]> {
    const db = getClient({ db: this.db, tx: input.tx });
    const rows = await db
      .select({ id: sector.id })
      .from(sector)
      .where(
        and(
          withChurchIsolation({ table: sector, churchId: input.churchId }),
          eq(sector.ministryId, input.ministryId),
        ),
      )
      .orderBy(asc(sql`lower(${sector.name})`), asc(sector.id));
    return rows.map((row) => row.id);
  }

  async listRoleIds(input: ScheduleExportScopeInput): Promise<string[]> {
    const db = getClient({ db: this.db, tx: input.tx });
    const rows = await db
      .select({ id: role.id })
      .from(role)
      .where(
        and(
          withChurchIsolation({ table: role, churchId: input.churchId }),
          eq(role.ministryId, input.ministryId),
        ),
      )
      .orderBy(asc(sql`lower(${role.name})`), asc(role.id));
    return rows.map((row) => row.id);
  }
}
