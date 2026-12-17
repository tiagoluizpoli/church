import {
  cycle,
  event,
  eventTimeBlock,
  ministry,
  ministryParticipation,
  shift,
  shiftRequirement,
  usualSetup,
} from '@church/db';
import { toDate } from '@lunalabs/time';
import { and, asc, eq, gt, sql } from 'drizzle-orm';
import type { DrizzleSchedulingArchiveBlockersInput } from './drizzle-scheduling-archive-blockers.types';
import type { ArchiveBlocker } from '@/modules/core/domain/archive-blockers';
import type {
  ArchiveBlockerAnswer,
  ListRoleArchiveBlockersInput,
  ListSectorArchiveBlockersInput,
} from '@/modules/core/domain/contracts/infrastructure/archive-blocker-answer';
import {
  getClient,
  withChurchIsolation,
} from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** Scheduling's answer: upcoming ShiftRequirements, then UsualSetup headcounts. */
export class DrizzleSchedulingArchiveBlockers implements ArchiveBlockerAnswer {
  constructor({ db }: DrizzleSchedulingArchiveBlockersInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  /** Upcoming ShiftRequirements and retained UsualSetup headcounts using the Role. */
  async listRoleArchiveBlockers({
    churchId,
    roleId,
    now,
    tx,
  }: ListRoleArchiveBlockersInput): Promise<ArchiveBlocker[]> {
    const db = getClient({ db: this.db, tx });
    const requirements = await db
      .selectDistinct({
        ministryId: ministry.id,
        ministryName: ministry.name,
        cycleId: cycle.id,
        cycleName: cycle.name,
        eventId: event.id,
        eventTimeBlockId: shift.eventTimeBlockId,
        eventStart: event.start,
      })
      .from(shiftRequirement)
      .innerJoin(shift, eq(shift.id, shiftRequirement.shiftId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shiftRequirement.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(cycle, eq(cycle.id, event.cycleId))
      .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
      .where(
        and(
          withChurchIsolation({ table: shiftRequirement, churchId }),
          eq(shiftRequirement.roleId, roleId),
          gt(event.end, toDate({ instant: now })),
        ),
      )
      .orderBy(
        asc(event.start),
        asc(event.id),
        asc(shift.eventTimeBlockId),
        asc(ministry.id),
      );
    const usualSetups = await db
      .select({
        ministryId: ministry.id,
        ministryName: ministry.name,
        templateTimeBlockId: usualSetup.sourceTemplateTimeBlockId,
      })
      .from(usualSetup)
      .innerJoin(ministry, eq(ministry.id, usualSetup.ministryId))
      .where(
        and(
          withChurchIsolation({ table: usualSetup, churchId }),
          sql`${usualSetup.headcounts} @> ${JSON.stringify([{ roleId }])}::jsonb`,
        ),
      )
      .orderBy(asc(usualSetup.sourceTemplateTimeBlockId), asc(usualSetup.id));
    return [
      ...requirements.map(
        ({ eventStart: _eventStart, ...located }): ArchiveBlocker => ({
          kind: 'requirement',
          ...located,
        }),
      ),
      ...usualSetups.map(
        (located): ArchiveBlocker => ({ kind: 'usual_setup', ...located }),
      ),
    ];
  }

  /** Upcoming requirement and UsualSetup locations, one per block. */
  async listSectorArchiveBlockers({
    churchId,
    sectorId,
    now,
    tx,
  }: ListSectorArchiveBlockersInput): Promise<ArchiveBlocker[]> {
    const client = getClient({ db: this.db, tx });
    const requirementRows = await client
      .selectDistinct({
        ministryId: ministry.id,
        ministryName: ministry.name,
        cycleId: cycle.id,
        cycleName: cycle.name,
        eventId: event.id,
        eventTimeBlockId: eventTimeBlock.id,
        eventStart: event.start,
        blockStart: eventTimeBlock.startTime,
      })
      .from(shiftRequirement)
      .innerJoin(shift, eq(shift.id, shiftRequirement.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
      .innerJoin(cycle, eq(cycle.id, event.cycleId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shiftRequirement.participationId),
      )
      .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
      .where(
        and(
          eq(shiftRequirement.sectorId, sectorId),
          withChurchIsolation({ table: shiftRequirement, churchId }),
          // An ongoing Event still blocks: only its end makes it past.
          gt(event.end, toDate({ instant: now })),
        ),
      )
      .orderBy(
        asc(event.start),
        asc(eventTimeBlock.startTime),
        asc(eventTimeBlock.id),
      );
    const usualSetupRows = await client
      .select({
        ministryId: ministry.id,
        ministryName: ministry.name,
        templateTimeBlockId: usualSetup.sourceTemplateTimeBlockId,
      })
      .from(usualSetup)
      .innerJoin(ministry, eq(ministry.id, usualSetup.ministryId))
      .where(
        and(
          withChurchIsolation({ table: usualSetup, churchId }),
          sql`${usualSetup.headcounts} @> ${JSON.stringify([{ sectorId }])}::jsonb`,
        ),
      )
      .orderBy(asc(usualSetup.sourceTemplateTimeBlockId), asc(usualSetup.id));
    return [
      ...requirementRows.map(
        ({ eventStart: _start, blockStart: _block, ...location }) => ({
          kind: 'requirement' as const,
          ...location,
        }),
      ),
      ...usualSetupRows.map((location) => ({
        kind: 'usual_setup' as const,
        ...location,
      })),
    ];
  }
}
