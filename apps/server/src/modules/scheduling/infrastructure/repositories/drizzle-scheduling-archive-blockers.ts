import {
  churchModule,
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
import { and, asc, eq, gt, isNotNull, sql } from 'drizzle-orm';
import type {
  DrizzleSchedulingArchiveBlockersInput,
  IsLockedInput,
  RemoveUsualSetupLinesInput,
  UsesLineInput,
  UsualSetupUsesInput,
} from './drizzle-scheduling-archive-blockers.types';
import { hasStoppedServing } from './serving-ministries';
import type {
  ArchiveBlocker,
  ArchiveUses,
} from '@/modules/core/domain/archive-blockers';
import type {
  ArchiveBlockerAnswer,
  ListRoleArchiveBlockersInput,
  ListSectorArchiveBlockersInput,
  RemoveRoleUsesInput,
  RemoveSectorUsesInput,
} from '@/modules/core/domain/contracts/infrastructure/archive-blocker-answer';
import {
  getClient,
  withChurchIsolation,
} from '@/modules/core/infrastructure/repositories/helpers';
import { liveEventTimeBlock } from '@/modules/core/infrastructure/repositories/live-event-time-block';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** Scheduling's answer: upcoming ShiftRequirements, then UsualSetup headcounts. */
export class DrizzleSchedulingArchiveBlockers implements ArchiveBlockerAnswer {
  readonly module = 'scheduling';

  constructor({ db }: DrizzleSchedulingArchiveBlockersInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  /** Upcoming ShiftRequirements, then the UsualSetup headcounts using the Role. */
  async listRoleArchiveBlockers({
    churchId,
    roleId,
    now,
    moduleOn,
    tx,
  }: ListRoleArchiveBlockersInput): Promise<ArchiveUses> {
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
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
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
          liveEventTimeBlock(),
        ),
      )
      .orderBy(
        asc(event.start),
        asc(event.id),
        asc(shift.eventTimeBlockId),
        asc(ministry.id),
      );
    const usualSetups = await this.usualSetupUses({
      churchId,
      match: { roleId },
      now,
      moduleOn,
      tx,
    });
    return {
      blockers: [
        ...requirements.map(
          ({ eventStart: _eventStart, ...located }): ArchiveBlocker => ({
            kind: 'requirement',
            ...located,
          }),
        ),
        ...usualSetups.blockers,
      ],
      removable: usualSetups.removable,
      ...(usualSetups.lockedCode && { lockedCode: usualSetups.lockedCode }),
    };
  }

  /** Upcoming requirement and UsualSetup locations, one per block. */
  async listSectorArchiveBlockers({
    churchId,
    sectorId,
    now,
    moduleOn,
    tx,
  }: ListSectorArchiveBlockersInput): Promise<ArchiveUses> {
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
          liveEventTimeBlock(),
        ),
      )
      .orderBy(
        asc(event.start),
        asc(eventTimeBlock.startTime),
        asc(eventTimeBlock.id),
      );
    const usualSetups = await this.usualSetupUses({
      churchId,
      match: { sectorId },
      now,
      moduleOn,
      tx,
    });
    return {
      blockers: [
        ...requirementRows.map(
          ({ eventStart: _start, blockStart: _block, ...location }) => ({
            kind: 'requirement' as const,
            ...location,
          }),
        ),
        ...usualSetups.blockers,
      ],
      removable: usualSetups.removable,
      ...(usualSetups.lockedCode && { lockedCode: usualSetups.lockedCode }),
    };
  }

  async removeRoleUses({
    churchId,
    roleId,
    tx,
  }: RemoveRoleUsesInput): Promise<void> {
    await this.removeUsualSetupLines({ churchId, match: { roleId }, tx });
  }

  async removeSectorUses({
    churchId,
    sectorId,
    tx,
  }: RemoveSectorUsesInput): Promise<void> {
    await this.removeUsualSetupLines({ churchId, match: { sectorId }, tx });
  }

  /**
   * The UsualSetup headcounts using the item: blockers while Scheduling is
   * on, and while it is off the Ministries that lose them on a confirmed
   * archive, the one change to an off Module's data (spec #1550 section 14).
   * A stopped Ministry's are removable too: nobody can edit them (#2072).
   * Locked, they still block, under Scheduling's read-only refusal.
   */
  private async usualSetupUses({
    churchId,
    match,
    now,
    moduleOn,
    tx,
  }: UsualSetupUsesInput): Promise<ArchiveUses> {
    const client = getClient({ db: this.db, tx });
    const using = and(
      withChurchIsolation({ table: usualSetup, churchId }),
      usesLine({ match }),
    );
    if (!moduleOn) {
      const removable = await client
        .selectDistinct({
          ministryId: ministry.id,
          ministryName: ministry.name,
        })
        .from(usualSetup)
        .innerJoin(ministry, eq(ministry.id, usualSetup.ministryId))
        .where(using)
        .orderBy(asc(ministry.name), asc(ministry.id));
      return { blockers: [], removable };
    }
    const rows = await client
      .select({
        ministryId: ministry.id,
        ministryName: ministry.name,
        templateTimeBlockId: usualSetup.sourceTemplateTimeBlockId,
        hasStopped: hasStoppedServing({ db: client, churchId, now }).mapWith(
          Boolean,
        ),
      })
      .from(usualSetup)
      .innerJoin(ministry, eq(ministry.id, usualSetup.ministryId))
      .where(using)
      .orderBy(asc(usualSetup.sourceTemplateTimeBlockId), asc(usualSetup.id));
    const locked = rows.length > 0 && (await this.isLocked({ churchId, tx }));
    const stopped = locked ? [] : rows.filter((row) => row.hasStopped);
    return {
      blockers: rows
        .filter((row) => !stopped.includes(row))
        .map(({ hasStopped: _hasStopped, ...location }) => ({
          kind: 'usual_setup' as const,
          ...location,
        })),
      removable: [
        ...new Map(
          stopped.map(({ ministryId, ministryName }) => [
            ministryId,
            { ministryId, ministryName },
          ]),
        ).values(),
      ],
      // Locked is on, never off: nothing is removable, and "change them first"
      // asks for what the Lock refuses (spec #1552).
      ...(locked && { lockedCode: 'SCHEDULING_READ_ONLY' }),
    };
  }

  /** Scheduling's own Lock, read in the archive's transaction after the Church lock. */
  private async isLocked({ churchId, tx }: IsLockedInput): Promise<boolean> {
    // list-order: at most one row, the Church's own Module; only its presence counts
    const rows = await getClient({ db: this.db, tx })
      .select({ module: churchModule.module })
      .from(churchModule)
      .where(
        and(
          eq(churchModule.churchId, churchId),
          eq(churchModule.module, this.module),
          isNotNull(churchModule.lockedSince),
        ),
      );
    return rows.length > 0;
  }

  /** Drops the matching headcount lines, keeping the others in order and every block. */
  private async removeUsualSetupLines({
    churchId,
    match,
    tx,
  }: RemoveUsualSetupLinesInput): Promise<void> {
    const line = JSON.stringify(match);
    await getClient({ db: this.db, tx })
      .update(usualSetup)
      .set({
        headcounts: sql`coalesce((
          select jsonb_agg(kept.line order by kept.position)
          from jsonb_array_elements(${usualSetup.headcounts})
            with ordinality as kept(line, position)
          where not kept.line @> ${line}::jsonb
        ), '[]'::jsonb)`,
      })
      .where(
        and(
          withChurchIsolation({ table: usualSetup, churchId }),
          usesLine({ match }),
        ),
      );
  }
}

/** A UsualSetup whose headcounts have a line naming the item. */
function usesLine({ match }: UsesLineInput) {
  return sql`${usualSetup.headcounts} @> ${JSON.stringify([match])}::jsonb`;
}
