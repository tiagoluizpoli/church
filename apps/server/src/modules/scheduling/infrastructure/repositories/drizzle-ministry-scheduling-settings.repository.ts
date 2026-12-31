import {
  actuallyServes,
  availabilityCheck,
  cycle,
  event,
  eventTimeBlock,
  ministry,
  ministryMembership,
  ministrySchedulingSettings,
  shift,
  unavailableShift,
} from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { fromDate, nowAsDate } from '@lunalabs/time';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type {
  CreateMinistrySchedulingPartInput,
  GetMinistrySchedulingPartInput,
  ListMinistryDirectionsInput,
  ListMinistryWorkingMinutesInput,
  ListServingMinistryIdsInput,
  ListUnavailabilityCyclesInput,
  MinistrySchedulingPart,
  MinistrySchedulingSettingsRepository,
  SaveMinistrySchedulingPartInput,
  SaveMinistrySchedulingSettingsInput,
  SetMinistryDefaultDirectionInput,
} from '../../domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import { actionable } from './drizzle-availability-check.repository';
import type {
  DrizzleMinistrySchedulingSettingsRepositoryInput,
  MinistrySchedulingPartRow,
} from './drizzle-ministry-scheduling-settings.repository.types';
import { selectServingMinistryIds } from './serving-ministries';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type {
  DefaultDirection,
  Ministry,
} from '@/modules/core/domain/entities/ministry';
import type { MinistryWorkingMinutes } from '@/modules/core/domain/services/planning/running-time-block.types';
import { mapMinistry } from '@/modules/core/infrastructure/mappers/ministry.mapper';
import {
  getClient,
  withChurchIsolation,
} from '@/modules/core/infrastructure/repositories/helpers';
import { workUnderWay } from '@/modules/core/infrastructure/repositories/work-under-way';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const partColumns = {
  stopRequestedAt: ministrySchedulingSettings.stopRequestedAt,
  prepMinutes: ministrySchedulingSettings.prepMinutes,
  wrapUpMinutes: ministrySchedulingSettings.wrapUpMinutes,
};

/** Read through the Ministry: a missing row reads as serving, with Prep and Wrap-up 0. */
const partThroughMinistryColumns = {
  stopRequestedAt: ministrySchedulingSettings.stopRequestedAt,
  prepMinutes: sql<number>`coalesce(${ministrySchedulingSettings.prepMinutes}, 0)`,
  wrapUpMinutes: sql<number>`coalesce(${ministrySchedulingSettings.wrapUpMinutes}, 0)`,
};

function toPart({
  stopRequestedAt,
  ...minutes
}: MinistrySchedulingPartRow): MinistrySchedulingPart {
  return {
    ...minutes,
    stopRequestedAt: stopRequestedAt
      ? fromDate({ date: stopRequestedAt })
      : null,
  };
}

export class DrizzleMinistrySchedulingSettingsRepository
  implements MinistrySchedulingSettingsRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleMinistrySchedulingSettingsRepositoryInput) {
    this.db = db;
  }

  async saveSettings({
    churchId,
    ministryId,
    changes,
    tx,
  }: SaveMinistrySchedulingSettingsInput): Promise<Ministry | undefined> {
    const client = getClient({ db: this.db, tx });
    const [owner] = await client
      .update(ministry)
      .set({ updatedAt: nowAsDate() })
      .where(
        and(
          eq(ministry.id, ministryId),
          withChurchIsolation({ table: ministry, churchId }),
        ),
      )
      .returning();
    if (!owner) return undefined;
    await client
      .insert(ministrySchedulingSettings)
      .values({ ministryId, churchId, ...changes })
      .onConflictDoUpdate({
        target: ministrySchedulingSettings.ministryId,
        set: changes,
      });
    return mapMinistry(owner);
  }

  async createPart({
    churchId,
    ministryId,
    serving,
    tx,
  }: CreateMinistrySchedulingPartInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .insert(ministrySchedulingSettings)
      .values({
        ministryId,
        churchId,
        stopRequestedAt: serving ? null : nowAsDate(),
      });
  }

  async getPart({
    churchId,
    ministryId,
    tx,
  }: GetMinistrySchedulingPartInput): Promise<
    MinistrySchedulingPart | undefined
  > {
    // list-order: one row, by the Ministry's primary key
    const [row] = await getClient({ db: this.db, tx })
      .select(partThroughMinistryColumns)
      .from(ministry)
      .leftJoin(
        ministrySchedulingSettings,
        eq(ministrySchedulingSettings.ministryId, ministry.id),
      )
      .where(
        and(
          eq(ministry.id, ministryId),
          withChurchIsolation({ table: ministry, churchId }),
        ),
      );
    return row && toPart(row);
  }

  async savePart({
    churchId,
    ministryId,
    serving,
    prepMinutes,
    wrapUpMinutes,
    tx,
  }: SaveMinistrySchedulingPartInput): Promise<
    MinistrySchedulingPart | undefined
  > {
    const client = getClient({ db: this.db, tx });
    // Touched first, as `saveSettings` does: a way in holding the Ministry's
    // share lock finishes before the stop is saved, or sees it.
    const [owner] = await client
      .update(ministry)
      .set({ updatedAt: nowAsDate() })
      .where(
        and(
          eq(ministry.id, ministryId),
          withChurchIsolation({ table: ministry, churchId }),
        ),
      )
      .returning({ id: ministry.id });
    if (!owner) return undefined;
    if (
      serving === undefined &&
      prepMinutes === undefined &&
      wrapUpMinutes === undefined
    ) {
      return this.getPart({ churchId, ministryId, tx });
    }
    const { stopRequestedAt: stopColumn } = ministrySchedulingSettings;
    const askedAt = nowAsDate();
    const firstStopKept = sql`coalesce(${stopColumn}, ${askedAt})`;
    const insertedStop =
      serving === undefined ? undefined : serving ? null : askedAt;
    const updatedStop =
      serving === undefined ? undefined : serving ? null : firstStopKept;
    // Writes a missing row, the values left out at their defaults.
    const [row] = await client
      .insert(ministrySchedulingSettings)
      .values({
        ministryId,
        churchId,
        stopRequestedAt: insertedStop,
        prepMinutes,
        wrapUpMinutes,
      })
      .onConflictDoUpdate({
        target: ministrySchedulingSettings.ministryId,
        set: {
          stopRequestedAt: updatedStop,
          prepMinutes,
          wrapUpMinutes,
        },
      })
      .returning(partColumns);
    return row && toPart(row);
  }

  listServing({
    churchId,
    ministryIds,
    tx,
  }: ListServingMinistryIdsInput): Promise<MinistryId[]> {
    const db = getClient({ db: this.db, tx });
    return selectServingMinistryIds({ db, churchId, ministryIds });
  }

  async listUnavailabilityCycles({
    churchId,
    ministryId,
    now,
    tx,
  }: ListUnavailabilityCyclesInput): Promise<CycleId[]> {
    // list-order: a set of Cycle ids, only membership is read
    const rows = await getClient({ db: this.db, tx })
      .selectDistinct({ cycleId: cycle.id })
      .from(unavailableShift)
      .innerJoin(
        availabilityCheck,
        eq(availabilityCheck.id, unavailableShift.availabilityCheckId),
      )
      .innerJoin(
        ministryMembership,
        eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
      )
      .innerJoin(shift, eq(shift.id, unavailableShift.shiftId))
      .innerJoin(
        actuallyServes,
        and(
          eq(actuallyServes.eventTimeBlockId, shift.eventTimeBlockId),
          eq(actuallyServes.ministryId, ministryMembership.ministryId),
        ),
      )
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
      .innerJoin(cycle, eq(cycle.id, event.cycleId))
      .where(and(workUnderWay({ churchId, ministryId, now }), actionable()));
    return rows.map((row) => row.cycleId as CycleId);
  }

  async listWorkingMinutes({
    churchId,
    ministryIds,
    tx,
  }: ListMinistryWorkingMinutesInput): Promise<MinistryWorkingMinutes[]> {
    if (ministryIds.length === 0) return [];
    const { ministryId, prepMinutes, wrapUpMinutes } =
      ministrySchedulingSettings;
    // list-order: the Ministry is the table's primary key
    const rows = await getClient({ db: this.db, tx })
      .select({ ministryId, prepMinutes, wrapUpMinutes })
      .from(ministrySchedulingSettings)
      .where(
        and(
          withChurchIsolation({ table: ministrySchedulingSettings, churchId }),
          inArray(ministryId, ministryIds),
        ),
      )
      .orderBy(asc(ministryId));
    return rows.map((row) => ({
      ...row,
      ministryId: row.ministryId as MinistryId,
    }));
  }

  async listDirections({
    churchId,
    tx,
  }: ListMinistryDirectionsInput): Promise<Map<MinistryId, DefaultDirection>> {
    // list-order: rows read into a Map
    const rows = await getClient({ db: this.db, tx })
      .select({
        ministryId: ministrySchedulingSettings.ministryId,
        defaultDirection: ministrySchedulingSettings.defaultDirection,
      })
      .from(ministrySchedulingSettings)
      .where(
        and(
          withChurchIsolation({ table: ministrySchedulingSettings, churchId }),
          eq(ministrySchedulingSettings.defaultDirection, 'all_in'),
        ),
      );
    return new Map(
      rows.map((row) => [row.ministryId as MinistryId, row.defaultDirection]),
    );
  }

  async setDefaultDirection({
    churchId,
    ministryId,
    defaultDirection,
    tx,
  }: SetMinistryDefaultDirectionInput): Promise<Ministry> {
    const owner = await this.saveSettings({
      churchId,
      ministryId,
      changes: { defaultDirection },
      tx,
    });
    if (!owner) throw new NotFoundError(`Ministry not found: ${ministryId}`);
    return owner;
  }
}
