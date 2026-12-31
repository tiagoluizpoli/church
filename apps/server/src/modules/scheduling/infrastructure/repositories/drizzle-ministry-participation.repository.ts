import {
  actuallyServes,
  assignment,
  availabilityCheck,
  cycle,
  event,
  eventTimeBlock,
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
} from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { fromDate, nowAsDate } from '@lunalabs/time';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  getTableColumns,
  gt,
  gte,
  inArray,
  isNull,
  min,
  ne,
  or,
  type SQL,
  type SQLWrapper,
  sql,
} from 'drizzle-orm';
import type {
  AssignmentCountInput,
  CountScheduleSwapsInput,
  CountSchedulesByStageInput,
  CreateParticipationInput,
  CreateParticipationsInput,
  CycleStaffingRow,
  FindAvailabilityRequestedAtInput,
  GetParticipationInput,
  HasCycleStaffingInput,
  ListCycleStaffingInput,
  ListInclusionsByParticipationsInput,
  ListInclusionsInput,
  ListMinistryStaffingInput,
  ListParticipationsByEventInput,
  ListParticipationsByIdsInput,
  ListParticipationsByMinistriesInput,
  ListParticipationsByMinistryEventsInput,
  ListParticipationsByMinistryInput,
  ListPublishedScheduleCyclesInput,
  ListScheduleLastToldInput,
  ListSchedulePairFactsInput,
  ListScheduleRowsInput,
  ListScheduleSummariesInput,
  ListSchedulesFactsInput,
  ListScopeParticipatingMinistriesInput,
  LockEventParticipationsInput,
  LockMinistrySchedulesInput,
  LockParticipationInput,
  LockScheduleParticipationsInput,
  MinistryParticipationRepository,
  MinistryStaffingRow,
  PublishedScheduleCycleRow,
  PublishedScheduleParticipation,
  RemoveLastToldAssignmentsInput,
  SaveScheduleLastToldInput,
  ScheduleCheckCountRow,
  ScheduleCountRow,
  ScheduleLastToldBySchedulesRow,
  ScheduleLastToldRow,
  SchedulePair,
  ScheduleRowsPage,
  ScheduleServingStateRow,
  ScheduleStageCountRow,
  ScheduleStagesInput,
  ScheduleSummaryRow,
  ScheduleSwapCountRow,
  ScopeParticipatingMinistry,
  SeededMinistry,
  SeedPlanningParticipationsInput,
  ServesLiveBlockInput,
  TouchParticipationInput,
  UpdateParticipationStateInput,
} from '../../domain/contracts/infrastructure/ministry-participation.repository';
import { ACTIVE_ASSIGNMENT_STATUSES } from '../../domain/entities/assignment';
import type { MinistryParticipation } from '../../domain/entities/ministry-participation';
import {
  aggregateCyclePrepareStatus,
  deriveScheduleParticipationState,
  SCHEDULE_STAGE_OPTIONS,
  SCHEDULE_STAGES_FURTHEST_BEHIND_FIRST,
  type ScheduleStage,
} from '../../domain/entities/ministry-participation';
import type { ParticipationEventTimeBlockInclusion } from '../../domain/entities/participation-event-time-block-inclusion';
import type { ScheduleListAccess } from '../../domain/permissions/scheduling-access';
import { SCHEDULE_LIST_PAST_BUCKET } from '../../domain/schedule-list-cursor';
import {
  mapMinistryParticipation,
  mapParticipationEventTimeBlockInclusion,
} from '../mappers/ministry-participation.mapper';
import type {
  AfterPositionInput,
  DrizzleMinistryParticipationRepositoryInput,
  InSchedulesInput,
  OpenSwapRequestCountsInput,
  RequirementStaffingScopeInput,
  StepCaseInput,
} from './drizzle-ministry-participation.repository.types';
import {
  actuallyServesOfParticipation,
  eventTimeBlockServedByParticipation,
} from './participation-actually-serves';
import { selectServingMinistryIds } from './serving-ministries';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { mapCycle } from '@/modules/core/infrastructure/mappers/cycle.mapper';
import { mapEvent } from '@/modules/core/infrastructure/mappers/event.mapper';
import { mapMinistry } from '@/modules/core/infrastructure/mappers/ministry.mapper';
import {
  getClient,
  isValidUuid,
  lockActiveMinistries,
  nameOrder,
  searchMatches,
  withChurchIsolation,
} from '@/modules/core/infrastructure/repositories/helpers';
import {
  liveEventTimeBlock,
  shownEventTimeBlock,
} from '@/modules/core/infrastructure/repositories/live-event-time-block';
import { permissionFilter } from '@/modules/core/infrastructure/repositories/permission-filter';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const NOT_SERVING: ScheduleStage = 'not_serving';

/** A serving state's step in the domain's furthest-behind-first table; the lowest step wins. */
const SERVING_STEP = sql`case ${ministryParticipation.state} ${sql.join(
  SCHEDULE_STAGES_FURTHEST_BEHIND_FIRST.map(([state], step) =>
    sql.raw(`when '${state}' then ${step}`),
  ),
  sql` `,
)} end`;

/** Maps a Schedule's lowest step to a value of its stage; no step means not serving. */
function caseOfStep({ step, literalOf }: StepCaseInput): SQL {
  return sql`case ${step} ${sql.join(
    SCHEDULE_STAGES_FURTHEST_BEHIND_FIRST.map(([, stage], index) =>
      sql.raw(`when ${index} then ${literalOf(stage)}`),
    ),
    sql` `,
  )} else ${sql.raw(literalOf(NOT_SERVING))} end`;
}

/** Rows of exactly these (Ministry, Cycle) pairs. */
function inSchedules({
  ministryColumn,
  cycleColumn,
  schedules,
}: InSchedulesInput): SQL {
  const pairs = sql.join(
    schedules.map(
      ({ ministryId, cycleId }) => sql`(${ministryId}::uuid, ${cycleId}::uuid)`,
    ),
    sql`, `,
  );
  return sql`(${ministryColumn}, ${cycleColumn}) in (${pairs})`;
}

/** Assignments of one requirement row in the given statuses; correlated, so a grouped query sums it. */
function assignmentCount({ statuses }: AssignmentCountInput): SQL<number> {
  return sql<number>`(select count(*) from ${assignment} where ${assignment.shiftRequirementId} = ${shiftRequirement.id} and ${inArray(assignment.status, statuses)})`;
}

/** Requirement headcount and seats held, summed over the grouped rows. */
function staffingTotals() {
  const sum = (value: SQL) =>
    sql<number>`coalesce(sum(${value}), 0)::int`.mapWith(Number);
  return {
    needed: sum(sql`${shiftRequirement.peopleNeeded}`).as('needed'),
    filled: sum(
      sql`least(${shiftRequirement.peopleNeeded}, ${assignmentCount({ statuses: ACTIVE_ASSIGNMENT_STATUSES })})`,
    ).as('filled'),
  };
}

/** Keyset predicate: rows strictly after the position in the order the keys describe. */
function afterPosition({ keys }: AfterPositionInput): SQL {
  return keys.reduceRight<SQL>(
    (rest, { column, value, descending }) =>
      sql`(${column} ${sql.raw(descending ? '<' : '>')} ${value} or (${column} = ${value} and ${rest}))`,
    sql`false`,
  );
}

const OWN_SCOPE = { churchId: 'churchId', ministryId: 'ministryId' } as const;

/** The Ministry Participations whose Schedules the caller may see. */
const visibleParticipations = (visibleTo: ScheduleListAccess) =>
  permissionFilter({
    ...visibleTo,
    table: ministryParticipation,
    columns: OWN_SCOPE,
  });

/** The Ministries whose Schedules the caller may see. */
const visibleMinistries = (visibleTo: ScheduleListAccess) =>
  permissionFilter({
    ...visibleTo,
    table: ministry,
    columns: { churchId: 'churchId', ministryId: 'id' },
  });

export class DrizzleMinistryParticipationRepository
  implements MinistryParticipationRepository
{
  constructor({ db }: DrizzleMinistryParticipationRepositoryInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  async listScheduleLastTold(
    input: ListScheduleLastToldInput,
  ): Promise<ScheduleLastToldRow[]> {
    const db = getClient({ db: this.db, tx: input.tx });
    // list-order: volunteer_id is unique in one Schedule (schedule_last_told_scope_idx); no id column
    const rows = await db
      .select()
      .from(scheduleLastTold)
      .where(
        and(
          eq(scheduleLastTold.churchId, input.churchId),
          eq(scheduleLastTold.ministryId, input.ministryId),
          eq(scheduleLastTold.cycleId, input.cycleId),
        ),
      )
      .orderBy(asc(scheduleLastTold.volunteerId));
    return rows.map((row) => ({
      volunteerId: row.volunteerId as ScheduleLastToldRow['volunteerId'],
      assignments: row.assignments as ScheduleLastToldRow['assignments'],
      toldAt: fromDate({ date: row.toldAt }),
    }));
  }

  async listScheduleLastToldBySchedules({
    churchId,
    schedules,
    tx,
  }: ListSchedulePairFactsInput): Promise<ScheduleLastToldBySchedulesRow[]> {
    if (schedules.length === 0) return [];
    const asked = inSchedules({
      ministryColumn: scheduleLastTold.ministryId,
      cycleColumn: scheduleLastTold.cycleId,
      schedules,
    });
    // list-order: (Ministry, Cycle, volunteer) is unique in a Church (schedule_last_told_scope_idx); no id column
    const rows = await getClient({ db: this.db, tx })
      .select()
      .from(scheduleLastTold)
      .where(and(eq(scheduleLastTold.churchId, churchId), asked))
      .orderBy(
        asc(scheduleLastTold.ministryId),
        asc(scheduleLastTold.cycleId),
        asc(scheduleLastTold.volunteerId),
      );
    return rows.map((row) => ({
      ministryId:
        row.ministryId as ScheduleLastToldBySchedulesRow['ministryId'],
      cycleId: row.cycleId as ScheduleLastToldBySchedulesRow['cycleId'],
      volunteerId: row.volunteerId as ScheduleLastToldRow['volunteerId'],
      assignments: row.assignments as ScheduleLastToldRow['assignments'],
      toldAt: fromDate({ date: row.toldAt }),
    }));
  }

  async listPublishedScheduleParticipations({
    churchId,
    schedules,
    tx,
  }: ListSchedulePairFactsInput): Promise<PublishedScheduleParticipation[]> {
    if (schedules.length === 0) return [];
    const asked = inSchedules({
      ministryColumn: ministryParticipation.ministryId,
      cycleColumn: event.cycleId,
      schedules,
    });
    const rows = await getClient({ db: this.db, tx })
      .select({ participation: ministryParticipation, event })
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(
        and(
          withChurchIsolation({ table: ministryParticipation, churchId }),
          withChurchIsolation({ table: event, churchId }),
          asked,
          eq(ministryParticipation.state, 'published'),
          ne(event.status, 'cancelled'),
        ),
      )
      .orderBy(
        asc(event.start),
        asc(event.end),
        asc(event.title),
        asc(event.id),
        asc(ministryParticipation.id),
      );
    return rows.map((row) => ({
      participation: mapMinistryParticipation(row.participation),
      event: mapEvent(row.event),
    }));
  }

  async saveScheduleLastTold(input: SaveScheduleLastToldInput): Promise<void> {
    const db = getClient({ db: this.db, tx: input.tx });
    await db
      .insert(scheduleLastTold)
      .values({
        churchId: input.churchId,
        ministryId: input.ministryId,
        cycleId: input.cycleId,
        volunteerId: input.volunteerId,
        assignments: input.assignments,
      })
      .onConflictDoUpdate({
        target: [
          scheduleLastTold.churchId,
          scheduleLastTold.ministryId,
          scheduleLastTold.cycleId,
          scheduleLastTold.volunteerId,
        ],
        set: { assignments: input.assignments, toldAt: nowAsDate() },
      });
  }

  async getById(input: GetParticipationInput): Promise<MinistryParticipation> {
    if (!isValidUuid(input.participationId)) {
      throw new NotFoundError(
        `Participation not found: ${input.participationId}`,
      );
    }

    const db = getClient({ db: this.db, tx: input.tx });
    // list-order: one participation by primary key
    const [row] = await db
      .select()
      .from(ministryParticipation)
      .where(
        and(
          eq(ministryParticipation.id, input.participationId),
          withChurchIsolation({
            table: ministryParticipation,
            churchId: input.churchId,
          }),
        ),
      );

    if (!row) {
      throw new NotFoundError(
        `Participation not found: ${input.participationId}`,
      );
    }

    return mapMinistryParticipation(row);
  }

  async lockById({
    churchId,
    participationId,
    tx,
  }: LockParticipationInput): Promise<MinistryParticipation> {
    if (!isValidUuid(participationId)) {
      throw new NotFoundError(`Participation not found: ${participationId}`);
    }

    // list-order: locks one participation by primary key
    const [row] = await getClient({ db: this.db, tx })
      .select()
      .from(ministryParticipation)
      .where(
        and(
          eq(ministryParticipation.id, participationId),
          withChurchIsolation({ table: ministryParticipation, churchId }),
        ),
      )
      .for('no key update');

    if (!row) {
      throw new NotFoundError(`Participation not found: ${participationId}`);
    }

    return mapMinistryParticipation(row);
  }

  async lockMinistrySchedules({
    churchId,
    ministryId,
    tx,
  }: LockMinistrySchedulesInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .select({ id: ministryParticipation.id })
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(cycle, eq(cycle.id, event.cycleId))
      .where(
        and(
          withChurchIsolation({ table: ministryParticipation, churchId }),
          eq(ministryParticipation.ministryId, ministryId),
          ne(cycle.state, 'past'),
        ),
      )
      .orderBy(asc(event.cycleId), asc(ministryParticipation.id))
      .for('no key update', { of: ministryParticipation });
  }

  async lockSchedule({
    churchId,
    ministryId,
    cycleId,
    tx,
  }: LockScheduleParticipationsInput): Promise<MinistryParticipation[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({ participation: ministryParticipation })
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(
        and(
          withChurchIsolation({ table: ministryParticipation, churchId }),
          eq(ministryParticipation.ministryId, ministryId),
          eq(event.cycleId, cycleId),
        ),
      )
      .orderBy(asc(ministryParticipation.id))
      .for('no key update', { of: ministryParticipation });

    return rows.map((row) => mapMinistryParticipation(row.participation));
  }

  async listByMinistryEvents({
    churchId,
    ministryId,
    eventIds,
    tx,
  }: ListParticipationsByMinistryEventsInput): Promise<
    MinistryParticipation[]
  > {
    if (eventIds.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .select()
      .from(ministryParticipation)
      .where(
        and(
          eq(ministryParticipation.ministryId, ministryId),
          inArray(ministryParticipation.eventId, eventIds),
          withChurchIsolation({ table: ministryParticipation, churchId }),
        ),
      )
      .orderBy(asc(ministryParticipation.id));
    return rows.map(mapMinistryParticipation);
  }

  async createMany({
    churchId,
    ministryId,
    eventIds,
    tx,
  }: CreateParticipationsInput): Promise<MinistryParticipation[]> {
    if (eventIds.length === 0) return [];
    // Another request may create the same participation at the same moment
    // (two leaders opening a new Schedule): skip it instead of failing.
    const rows = await getClient({ db: this.db, tx })
      .insert(ministryParticipation)
      .values(eventIds.map((eventId) => ({ churchId, ministryId, eventId })))
      .onConflictDoNothing({
        target: [
          ministryParticipation.ministryId,
          ministryParticipation.eventId,
        ],
      })
      .returning();
    const byEvent = new Map(rows.map((row) => [row.eventId, row]));
    return eventIds.flatMap((eventId) => {
      const row = byEvent.get(eventId);
      return row ? [mapMinistryParticipation(row)] : [];
    });
  }

  async create(
    input: CreateParticipationInput,
  ): Promise<MinistryParticipation> {
    const db = getClient({ db: this.db, tx: input.tx });
    const [row] = await db
      .insert(ministryParticipation)
      .values({
        churchId: input.churchId,
        ministryId: input.ministryId,
        eventId: input.eventId,
      })
      .returning();

    if (!row) {
      throw new Error('Ministry participation insert failed');
    }

    return mapMinistryParticipation(row);
  }

  async listByEvent(
    input: ListParticipationsByEventInput,
  ): Promise<MinistryParticipation[]> {
    const db = getClient({ db: this.db, tx: input.tx });
    const rows = await db
      .select(getTableColumns(ministryParticipation))
      .from(ministryParticipation)
      .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
      .where(
        and(
          eq(ministryParticipation.eventId, input.eventId),
          withChurchIsolation({
            table: ministryParticipation,
            churchId: input.churchId,
          }),
        ),
      )
      .orderBy(
        asc(sql`lower(${ministry.name})`),
        asc(ministry.id),
        asc(ministryParticipation.id),
      );

    return rows.map(mapMinistryParticipation);
  }

  async listByMinistry(
    input: ListParticipationsByMinistryInput,
  ): Promise<MinistryParticipation[]> {
    const db = getClient({ db: this.db, tx: input.tx });
    const conditions = [
      eq(ministryParticipation.ministryId, input.ministryId),
      withChurchIsolation({
        table: ministryParticipation,
        churchId: input.churchId,
      }),
    ];

    if (input.state) {
      conditions.push(eq(ministryParticipation.state, input.state));
    }
    if (input.cycleId) conditions.push(eq(event.cycleId, input.cycleId));

    const rows = await db
      .select(getTableColumns(ministryParticipation))
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(and(...conditions))
      .orderBy(asc(event.start), asc(ministryParticipation.id));

    return rows.map(mapMinistryParticipation);
  }

  async listByMinistries({
    churchId,
    ministryIds,
    state,
    tx,
  }: ListParticipationsByMinistriesInput): Promise<MinistryParticipation[]> {
    if (ministryIds.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .select(getTableColumns(ministryParticipation))
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(cycle, eq(cycle.id, event.cycleId))
      .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
      .where(
        and(
          inArray(ministryParticipation.ministryId, ministryIds),
          withChurchIsolation({ table: ministryParticipation, churchId }),
          state ? eq(ministryParticipation.state, state) : undefined,
        ),
      )
      .orderBy(
        asc(nameOrder({ name: ministry.name })),
        asc(nameOrder({ name: cycle.name })),
        asc(event.start),
        asc(ministryParticipation.id),
      );
    return rows.map(mapMinistryParticipation);
  }

  async listByIds(
    input: ListParticipationsByIdsInput,
  ): Promise<MinistryParticipation[]> {
    if (input.participationIds.length === 0) {
      return [];
    }

    const db = getClient({ db: this.db, tx: input.tx });
    const rows = await db
      .select(getTableColumns(ministryParticipation))
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(
        and(
          inArray(ministryParticipation.id, input.participationIds),
          withChurchIsolation({
            table: ministryParticipation,
            churchId: input.churchId,
          }),
        ),
      )
      .orderBy(asc(event.start), asc(ministryParticipation.id));

    return rows.map(mapMinistryParticipation);
  }

  async updateState(
    input: UpdateParticipationStateInput,
  ): Promise<MinistryParticipation> {
    const db = getClient({ db: this.db, tx: input.tx });
    const [row] = await db
      .update(ministryParticipation)
      .set({
        state: input.state,
        updatedAt: nowAsDate(),
      })
      .where(
        and(
          eq(ministryParticipation.id, input.participationId),
          withChurchIsolation({
            table: ministryParticipation,
            churchId: input.churchId,
          }),
        ),
      )
      .returning();

    if (!row) {
      throw new NotFoundError(
        `Participation not found: ${input.participationId}`,
      );
    }

    return mapMinistryParticipation(row);
  }

  async seedParticipations(
    input: SeedPlanningParticipationsInput,
  ): Promise<SeededMinistry[]> {
    const db = getClient({ db: this.db, tx: input.tx });
    const active = await lockActiveMinistries({
      db,
      churchId: input.churchId,
    });
    // Nothing new starts for a Stopping or stopped Ministry (#1546).
    const servingIds = new Set<string>(
      await selectServingMinistryIds({
        db,
        churchId: input.churchId,
        ministryIds: active.map(({ id }) => id),
      }),
    );
    const ministries = active.filter(({ id }) => servingIds.has(id));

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
      .innerJoin(actuallyServes, actuallyServesOfParticipation())
      .innerJoin(eventTimeBlock, eventTimeBlockServedByParticipation())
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

  async hasCycleStaffing({
    churchId,
    cycleId,
    tx,
  }: HasCycleStaffingInput): Promise<boolean> {
    const db = getClient({ db: this.db, tx });
    const participationIds = db
      .select({ id: ministryParticipation.id })
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(
        and(
          eq(event.cycleId, cycleId),
          withChurchIsolation({ table: ministryParticipation, churchId }),
        ),
      );
    // Sequential: concurrent queries on one transaction connection warn in pg.
    const checks = [
      () =>
        db
          .select({ id: shift.id })
          .from(shift)
          .where(inArray(shift.participationId, participationIds))
          .limit(1),
      () =>
        db
          .select({ id: ministryParticipation.id })
          .from(ministryParticipation)
          .innerJoin(actuallyServes, actuallyServesOfParticipation())
          .innerJoin(eventTimeBlock, eventTimeBlockServedByParticipation())
          .where(inArray(ministryParticipation.id, participationIds))
          .limit(1),
      () =>
        db
          .select({ id: ministryParticipation.id })
          .from(ministryParticipation)
          .where(
            and(
              inArray(ministryParticipation.id, participationIds),
              ne(ministryParticipation.state, 'preparing'),
            ),
          )
          .limit(1),
      () =>
        db
          .select({ id: availabilityCheck.id })
          .from(availabilityCheck)
          .where(
            and(
              eq(availabilityCheck.cycleId, cycleId),
              withChurchIsolation({ table: availabilityCheck, churchId }),
            ),
          )
          .limit(1),
    ];
    for (const check of checks) {
      if ((await check()).length > 0) return true;
    }
    return false;
  }

  async findAvailabilityRequestedAt({
    churchId,
    cycleId,
    ministryId,
    tx,
  }: FindAvailabilityRequestedAtInput): Promise<Date | null> {
    const [row] = await getClient({ db: this.db, tx })
      .select({ requestedAt: min(availabilityCheck.createdAt) })
      .from(availabilityCheck)
      .innerJoin(
        ministryMembership,
        eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
      )
      .where(
        and(
          eq(availabilityCheck.cycleId, cycleId),
          eq(ministryMembership.ministryId, ministryId),
          withChurchIsolation({ table: availabilityCheck, churchId }),
        ),
      );
    return row?.requestedAt ?? null;
  }

  listInclusions({
    participationId,
    ...input
  }: ListInclusionsInput): Promise<ParticipationEventTimeBlockInclusion[]> {
    return this.listInclusionsByParticipations({
      ...input,
      participationIds: [participationId],
    });
  }

  async listInclusionsByParticipations(
    input: ListInclusionsByParticipationsInput,
  ): Promise<ParticipationEventTimeBlockInclusion[]> {
    if (input.participationIds.length === 0) return [];
    const db = getClient({ db: this.db, tx: input.tx });
    // list-order: one row per participation and block, ordered by both ids
    const rows = await db
      .select({
        churchId: actuallyServes.churchId,
        participationId: ministryParticipation.id,
        eventTimeBlockId: actuallyServes.eventTimeBlockId,
      })
      .from(ministryParticipation)
      .innerJoin(actuallyServes, actuallyServesOfParticipation())
      .innerJoin(eventTimeBlock, eventTimeBlockServedByParticipation())
      .where(
        and(
          inArray(ministryParticipation.id, input.participationIds),
          withChurchIsolation({
            table: actuallyServes,
            churchId: input.churchId,
          }),
        ),
      )
      .orderBy(
        asc(ministryParticipation.id),
        asc(actuallyServes.eventTimeBlockId),
      );

    return rows.map(mapParticipationEventTimeBlockInclusion);
  }

  async servesLiveBlock({
    churchId,
    participationId,
    tx,
  }: ServesLiveBlockInput): Promise<boolean> {
    const [row] = await getClient({ db: this.db, tx })
      .select({ participationId: ministryParticipation.id })
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(actuallyServes, actuallyServesOfParticipation())
      .innerJoin(eventTimeBlock, eventTimeBlockServedByParticipation())
      .where(
        and(
          eq(ministryParticipation.id, participationId),
          withChurchIsolation({ table: ministryParticipation, churchId }),
          liveEventTimeBlock(),
        ),
      )
      .limit(1);
    return row !== undefined;
  }

  async touch(input: TouchParticipationInput): Promise<void> {
    const db = getClient({ db: this.db, tx: input.tx });
    await db
      .update(ministryParticipation)
      .set({ touchedAt: nowAsDate() })
      .where(
        and(
          eq(ministryParticipation.id, input.participationId),
          withChurchIsolation({
            table: ministryParticipation,
            churchId: input.churchId,
          }),
          isNull(ministryParticipation.touchedAt),
        ),
      );
  }

  async listScheduleSummaries(
    input: ListScheduleSummariesInput,
  ): Promise<ScheduleSummaryRow[]> {
    const db = getClient({ db: this.db, tx: input.tx });

    const openCycles = await db
      .select({
        id: cycle.id,
        name: cycle.name,
        startDate: cycle.startDate,
        endDate: cycle.endDate,
      })
      .from(cycle)
      .where(
        and(
          withChurchIsolation({ table: cycle, churchId: input.churchId }),
          eq(cycle.state, 'open'),
        ),
      )
      .orderBy(asc(cycle.startDate), asc(cycle.id));

    if (openCycles.length === 0) {
      return [];
    }

    const cycles = openCycles;

    if (cycles.length === 0) {
      return [];
    }

    const cycleIds = cycles.map((cycle) => cycle.id);

    // Ministry-scoped participations joined to their cycle, church-isolated
    // on both sides of the join. No fanout risk here (one row per event).
    // list-order: reduced to per-cycle counts
    const participations = await db
      .select({
        id: ministryParticipation.id,
        cycleId: event.cycleId,
        state: ministryParticipation.state,
        touchedAt: ministryParticipation.touchedAt,
      })
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(
        and(
          withChurchIsolation({
            table: ministryParticipation,
            churchId: input.churchId,
          }),
          withChurchIsolation({ table: event, churchId: input.churchId }),
          eq(ministryParticipation.ministryId, input.ministryId),
          inArray(event.cycleId, cycleIds),
        ),
      );

    const participationIds = participations.map((row) => row.id);

    // Event time block counts computed as a separate query (not an additional join on
    // the query above) specifically to avoid join fanout inflating the
    // touched/published/requested-or-later counts derived from `participations`.
    const eventTimeBlockCounts =
      participationIds.length === 0
        ? []
        : // list-order: one row per participation: grouped and ordered by participation_id
          await db
            .select({
              participationId: ministryParticipation.id,
              eventTimeBlockCount: count(),
            })
            .from(ministryParticipation)
            .innerJoin(actuallyServes, actuallyServesOfParticipation())
            .innerJoin(eventTimeBlock, eventTimeBlockServedByParticipation())
            .where(
              and(
                withChurchIsolation({
                  table: actuallyServes,
                  churchId: input.churchId,
                }),
                inArray(ministryParticipation.id, participationIds),
              ),
            )
            .groupBy(ministryParticipation.id)
            .orderBy(asc(ministryParticipation.id));

    const eventTimeBlockCountByParticipationId = new Map(
      eventTimeBlockCounts.map((row) => [
        row.participationId,
        row.eventTimeBlockCount,
      ]),
    );

    const participationsByCycleId = new Map<string, typeof participations>();
    for (const participation of participations) {
      const list = participationsByCycleId.get(participation.cycleId) ?? [];
      list.push(participation);
      participationsByCycleId.set(participation.cycleId, list);
    }

    return cycles.map((cycle) => {
      const cycleParticipations = participationsByCycleId.get(cycle.id) ?? [];
      const eventCount = cycleParticipations.length;
      const eventTimeBlockCount = cycleParticipations.reduce(
        (sum, participation) =>
          sum +
          (eventTimeBlockCountByParticipationId.get(participation.id) ?? 0),
        0,
      );
      const touchedCount = cycleParticipations.filter(
        (participation) => participation.touchedAt !== null,
      ).length;
      const publishedCount = cycleParticipations.filter(
        (participation) => participation.state === 'published',
      ).length;
      const requestedOrLaterCount = cycleParticipations.filter(
        (participation) => participation.state !== 'preparing',
      ).length;

      const {
        status,
        availabilityRequestedForAll,
        availabilityRequestedForAny,
      } = aggregateCyclePrepareStatus({
        eventCount,
        touchedCount,
        publishedCount,
        requestedOrLaterCount,
      });

      return {
        cycleId: cycle.id,
        name: cycle.name,
        startDate: cycle.startDate,
        endDate: cycle.endDate,
        isPartOf: eventCount > 0,
        eventCount,
        eventTimeBlockCount,
        status,
        availabilityRequestedForAll,
        availabilityRequestedForAny,
      };
    });
  }

  async listScheduleRows({
    stage,
    attention,
    after,
    limit,
    ...scope
  }: ListScheduleRowsInput): Promise<ScheduleRowsPage> {
    if (scope.cycleStates.length === 0) return { rows: [] };
    const schedules = this.scheduleStages(scope);
    const nameKey = sql<string>`lower(${ministry.name})`;
    const rows = await getClient({ db: this.db, tx: scope.tx })
      .select({
        ministry,
        cycle,
        stage: schedules.stage,
        bucket: schedules.bucket,
        nameKey,
      })
      .from(schedules)
      .innerJoin(ministry, eq(ministry.id, schedules.ministryId))
      .innerJoin(cycle, eq(cycle.id, schedules.cycleId))
      .where(
        and(
          stage ? eq(schedules.stage, stage) : undefined,
          attention
            ? and(
                ne(cycle.state, 'past'),
                ne(schedules.stage, NOT_SERVING),
                or(
                  ne(schedules.stage, 'published'),
                  gt(schedules.openSwapRequests, 0),
                ),
              )
            : undefined,
          after
            ? afterPosition({
                keys: [
                  { column: schedules.bucket, value: after.bucket },
                  {
                    column: cycle.startDate,
                    value: sql`${after.startDate}::date`,
                    descending: true,
                  },
                  {
                    column: cycle.endDate,
                    value: sql`${after.endDate}::date`,
                    descending: true,
                  },
                  { column: cycle.id, value: after.cycleId },
                  { column: nameKey, value: after.ministryNameKey },
                  { column: ministry.id, value: after.ministryId },
                ],
              })
            : undefined,
        ),
      )
      .orderBy(
        asc(schedules.bucket),
        desc(cycle.startDate),
        desc(cycle.endDate),
        asc(cycle.id),
        asc(nameKey),
        asc(ministry.id),
      )
      .limit(limit + 1);
    const page = rows.slice(0, limit).map((row) => ({
      ministry: mapMinistry(row.ministry),
      cycle: mapCycle(row.cycle),
      stage: row.stage,
      bucket: row.bucket,
      nameKey: row.nameKey,
    }));
    const last = page.at(-1);
    return {
      rows: page.map(({ ministry, cycle, stage }) => ({
        ministry,
        cycle,
        stage,
      })),
      next:
        last && rows.length > limit
          ? {
              bucket: last.bucket,
              startDate: last.cycle.startDate,
              endDate: last.cycle.endDate,
              cycleId: last.cycle.id,
              ministryNameKey: last.nameKey,
              ministryId: last.ministry.id,
            }
          : undefined,
    };
  }

  async countCurrentSchedulesByStage({
    churchId,
    visibleTo,
    tx,
  }: CountSchedulesByStageInput): Promise<ScheduleStageCountRow[]> {
    const schedules = this.scheduleStages({
      churchId,
      visibleTo,
      cycleStates: ['open'],
      tx,
    });
    // list-order: one row per stage: grouped and ordered by it
    return getClient({ db: this.db, tx })
      .select({ stage: schedules.stage, count: sql<number>`count(*)::int` })
      .from(schedules)
      .groupBy(schedules.stage)
      .orderBy(asc(schedules.stage));
  }

  /**
   * Every active Ministry × Cycle pair in scope with its stage, list bucket and open Swap requests.
   * The stage is the furthest-behind state serving a live block, read from the domain's own table.
   */
  private scheduleStages({
    churchId,
    visibleTo,
    ministryId,
    cycleId,
    cycleStates,
    search,
    tx,
  }: ScheduleStagesInput) {
    const client = getClient({ db: this.db, tx });
    const participations = visibleParticipations(visibleTo);
    const serving = client
      .select({
        ministryId: ministryParticipation.ministryId,
        cycleId: event.cycleId,
        step: sql<number>`min(${SERVING_STEP})`.as('step'),
      })
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(
        and(
          withChurchIsolation({ table: ministryParticipation, churchId }),
          withChurchIsolation({ table: event, churchId }),
          participations,
          exists(
            client
              .select({ one: sql`1` })
              .from(actuallyServes)
              .innerJoin(
                eventTimeBlock,
                eq(eventTimeBlock.id, actuallyServes.eventTimeBlockId),
              )
              .where(
                and(
                  withChurchIsolation({ table: actuallyServes, churchId }),
                  eq(
                    actuallyServes.ministryId,
                    ministryParticipation.ministryId,
                  ),
                  eq(eventTimeBlock.eventId, ministryParticipation.eventId),
                  // A cancelled Event or block asks for nobody: it serves nothing.
                  liveEventTimeBlock(),
                ),
              ),
          ),
        ),
      )
      .groupBy(ministryParticipation.ministryId, event.cycleId)
      .as('serving');
    const swaps = this.openSwapRequestCounts({
      churchId,
      within: participations,
      tx,
    }).as('swaps');
    return client
      .select({
        ministryId: sql<string>`${ministry.id}`.as('schedule_ministry_id'),
        cycleId: sql<string>`${cycle.id}`.as('schedule_cycle_id'),
        stage: sql<ScheduleStage>`${caseOfStep({
          step: serving.step,
          literalOf: (stage) => `'${stage}'`,
        })}`.as('stage'),
        // Current Schedules sort by stage rank; Past ones share the bucket after them.
        bucket: sql<number>`case when ${cycle.state} = 'past' then ${sql.raw(
          String(SCHEDULE_LIST_PAST_BUCKET),
        )} else ${caseOfStep({
          step: serving.step,
          literalOf: (stage) => String(SCHEDULE_STAGE_OPTIONS.indexOf(stage)),
        })} end`.as('bucket'),
        openSwapRequests: sql<number>`coalesce(${swaps.count}, 0)`.as(
          'open_swap_requests',
        ),
      })
      .from(ministry)
      .innerJoin(cycle, eq(cycle.churchId, ministry.churchId))
      .leftJoin(
        serving,
        and(eq(serving.ministryId, ministry.id), eq(serving.cycleId, cycle.id)),
      )
      .leftJoin(
        swaps,
        and(eq(swaps.ministryId, ministry.id), eq(swaps.cycleId, cycle.id)),
      )
      .where(
        and(
          withChurchIsolation({ table: ministry, churchId }),
          withChurchIsolation({ table: cycle, churchId }),
          isNull(ministry.deletedAt),
          visibleMinistries(visibleTo),
          ministryId ? eq(ministry.id, ministryId) : undefined,
          cycleId ? eq(cycle.id, cycleId) : undefined,
          inArray(cycle.state, cycleStates),
          search
            ? or(
                searchMatches({ column: ministry.name, search }),
                searchMatches({ column: cycle.name, search }),
              )
            : undefined,
        ),
      )
      .as('schedules');
  }

  async listScheduleServingStates({
    churchId,
    ministryIds,
    cycleIds,
    tx,
  }: ListSchedulesFactsInput): Promise<ScheduleServingStateRow[]> {
    // list-order: distinct rows, ordered by every selected column
    return getClient({ db: this.db, tx })
      .selectDistinct({
        ministryId: ministryParticipation.ministryId,
        cycleId: event.cycleId,
        state: ministryParticipation.state,
      })
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(actuallyServes, actuallyServesOfParticipation())
      .innerJoin(eventTimeBlock, eventTimeBlockServedByParticipation())
      .where(
        and(
          withChurchIsolation({ table: ministryParticipation, churchId }),
          withChurchIsolation({ table: event, churchId }),
          withChurchIsolation({ table: actuallyServes, churchId }),
          inArray(ministryParticipation.ministryId, ministryIds),
          inArray(event.cycleId, cycleIds),
          ne(event.status, 'cancelled'),
        ),
      )
      .orderBy(
        asc(ministryParticipation.ministryId),
        asc(event.cycleId),
        asc(ministryParticipation.state),
      );
  }

  async listUntouchedSchedules({
    churchId,
    ministryIds,
    cycleIds,
    tx,
  }: ListSchedulesFactsInput): Promise<SchedulePair[]> {
    // list-order: one row per (Ministry, Cycle): grouped and ordered by both
    const rows = await getClient({ db: this.db, tx })
      .select({
        ministryId: ministryParticipation.ministryId,
        cycleId: event.cycleId,
      })
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(
        and(
          withChurchIsolation({ table: ministryParticipation, churchId }),
          withChurchIsolation({ table: event, churchId }),
          inArray(ministryParticipation.ministryId, ministryIds),
          inArray(event.cycleId, cycleIds),
          ne(event.status, 'cancelled'),
        ),
      )
      .groupBy(ministryParticipation.ministryId, event.cycleId)
      .having(
        sql`bool_and(${ministryParticipation.touchedAt} is null and ${ministryParticipation.state} = 'preparing')`,
      )
      .orderBy(asc(ministryParticipation.ministryId), asc(event.cycleId));
    return rows.map(({ ministryId, cycleId }) => ({
      ministryId: ministryId as MinistryId,
      cycleId: cycleId as CycleId,
    }));
  }

  async listPublishedScheduleCycles({
    churchId,
    ministryId,
    from,
    tx,
  }: ListPublishedScheduleCyclesInput): Promise<PublishedScheduleCycleRow[]> {
    // Serving rows as in listScheduleServingStates; the furthest-behind state
    // wins (deriveScheduleStage), so a Schedule is published when all are.
    const rows = await getClient({ db: this.db, tx })
      .select({ cycleId: cycle.id, cycleName: cycle.name })
      .from(cycle)
      .innerJoin(event, eq(event.cycleId, cycle.id))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.eventId, event.id),
      )
      .innerJoin(actuallyServes, actuallyServesOfParticipation())
      .innerJoin(eventTimeBlock, eventTimeBlockServedByParticipation())
      .where(
        and(
          withChurchIsolation({ table: cycle, churchId }),
          withChurchIsolation({ table: event, churchId }),
          withChurchIsolation({ table: ministryParticipation, churchId }),
          withChurchIsolation({ table: actuallyServes, churchId }),
          eq(ministryParticipation.ministryId, ministryId),
          ne(event.status, 'cancelled'),
          gte(cycle.endDate, from),
        ),
      )
      .groupBy(cycle.id)
      .having(sql`bool_and(${ministryParticipation.state} = 'published')`)
      .orderBy(asc(cycle.startDate), asc(cycle.id));
    return rows.map(({ cycleId, cycleName }) => ({
      cycleId: cycleId as CycleId,
      cycleName,
    }));
  }

  async countScheduleLateMarks({
    churchId,
    ministryIds,
    cycleIds,
    tx,
  }: ListSchedulesFactsInput): Promise<ScheduleCountRow[]> {
    // list-order: one row per (Ministry, Cycle): grouped and ordered by both
    return getClient({ db: this.db, tx })
      .select({
        ministryId: ministryParticipation.ministryId,
        cycleId: event.cycleId,
        count: count(),
      })
      .from(assignment)
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, assignment.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(
        unavailableShift,
        eq(unavailableShift.shiftId, assignment.shiftId),
      )
      .innerJoin(
        availabilityCheck,
        eq(availabilityCheck.id, unavailableShift.availabilityCheckId),
      )
      .innerJoin(
        ministryMembership,
        eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
      )
      .where(
        and(
          withChurchIsolation({ table: assignment, churchId }),
          eq(ministryMembership.volunteerId, assignment.volunteerId),
          eq(ministryMembership.ministryId, ministryParticipation.ministryId),
          eq(availabilityCheck.cycleId, event.cycleId),
          isNull(availabilityCheck.withdrawnAt),
          eq(ministryMembership.status, 'active'),
          gt(unavailableShift.createdAt, assignment.assignedAt),
          inArray(assignment.status, ACTIVE_ASSIGNMENT_STATUSES),
          inArray(ministryParticipation.ministryId, ministryIds),
          inArray(event.cycleId, cycleIds),
        ),
      )
      .groupBy(ministryParticipation.ministryId, event.cycleId)
      .orderBy(asc(ministryParticipation.ministryId), asc(event.cycleId));
  }

  async countScheduleOpenSwapRequests({
    churchId,
    ministryIds,
    cycleIds,
    tx,
  }: CountScheduleSwapsInput): Promise<ScheduleSwapCountRow[]> {
    return this.openSwapRequestCounts({
      churchId,
      within: inArray(ministryParticipation.ministryId, ministryIds),
      cycleIds,
      tx,
    }).orderBy(
      asc(min(shift.startTime)),
      asc(ministryParticipation.ministryId),
      asc(event.cycleId),
    );
  }

  private openSwapRequestCounts({
    churchId,
    within,
    cycleIds,
    tx,
  }: OpenSwapRequestCountsInput) {
    // list-order: a builder: each caller orders it or aliases it as a subquery
    return getClient({ db: this.db, tx })
      .select({
        ministryId: ministryParticipation.ministryId,
        cycleId: event.cycleId,
        count: sql<number>`count(*)::int`.as('open_swap_request_count'),
        // The group's own rows are never empty, so `min` always answers.
        firstShiftStart: sql<Date>`${min(shift.startTime)}`
          .mapWith(shift.startTime)
          .as('first_shift_start'),
      })
      .from(swapRequest)
      .innerJoin(assignment, eq(assignment.id, swapRequest.assignmentId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, assignment.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .where(
        and(
          withChurchIsolation({ table: swapRequest, churchId }),
          // Same predicate as the leader list's open count (not derived-expired).
          eq(swapRequest.status, 'open'),
          gt(shift.startTime, nowAsDate()),
          within,
          cycleIds ? inArray(event.cycleId, cycleIds) : undefined,
        ),
      )
      .groupBy(ministryParticipation.ministryId, event.cycleId);
  }

  async countScheduleGaps({
    churchId,
    ministryIds,
    cycleIds,
    tx,
  }: ListSchedulesFactsInput): Promise<ScheduleCountRow[]> {
    // Per-requirement shortfall via a correlated count: one batched query, no fan-out.
    const assigned = sql<number>`(select count(*) from ${assignment} where ${assignment.shiftRequirementId} = ${shiftRequirement.id} and ${inArray(assignment.status, ACTIVE_ASSIGNMENT_STATUSES)})`;
    // list-order: one row per (Ministry, Cycle): grouped and ordered by both
    return getClient({ db: this.db, tx })
      .select({
        ministryId: ministryParticipation.ministryId,
        cycleId: event.cycleId,
        count:
          sql<number>`coalesce(sum(greatest(${shiftRequirement.peopleNeeded} - ${assigned}, 0)), 0)`.mapWith(
            Number,
          ),
      })
      .from(shiftRequirement)
      .innerJoin(shift, eq(shift.id, shiftRequirement.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shiftRequirement.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(sector, eq(sector.id, shiftRequirement.sectorId))
      .innerJoin(role, eq(role.id, shiftRequirement.roleId))
      .where(
        and(
          withChurchIsolation({ table: shiftRequirement, churchId }),
          liveEventTimeBlock(),
          gt(shift.startTime, nowAsDate()),
          isNull(sector.archivedAt),
          isNull(role.archivedAt),
          inArray(ministryParticipation.ministryId, ministryIds),
          inArray(event.cycleId, cycleIds),
        ),
      )
      .groupBy(ministryParticipation.ministryId, event.cycleId)
      .orderBy(asc(ministryParticipation.ministryId), asc(event.cycleId));
  }

  async countScheduleAssignments({
    churchId,
    ministryIds,
    cycleIds,
    tx,
  }: ListSchedulesFactsInput): Promise<ScheduleCountRow[]> {
    // list-order: one row per (Ministry, Cycle): grouped and ordered by both
    return getClient({ db: this.db, tx })
      .select({
        ministryId: ministryParticipation.ministryId,
        cycleId: event.cycleId,
        count: sql<number>`count(*)::int`.mapWith(Number),
      })
      .from(assignment)
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, assignment.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(
        and(
          withChurchIsolation({ table: assignment, churchId }),
          shownEventTimeBlock(),
          inArray(assignment.status, ACTIVE_ASSIGNMENT_STATUSES),
          inArray(ministryParticipation.ministryId, ministryIds),
          inArray(event.cycleId, cycleIds),
        ),
      )
      .groupBy(ministryParticipation.ministryId, event.cycleId)
      .orderBy(asc(ministryParticipation.ministryId), asc(event.cycleId));
  }

  async countScheduleChecks({
    churchId,
    ministryIds,
    cycleIds,
    tx,
  }: ListSchedulesFactsInput): Promise<ScheduleCheckCountRow[]> {
    // list-order: one row per (Ministry, Cycle): grouped and ordered by both
    return getClient({ db: this.db, tx })
      .select({
        ministryId: ministryMembership.ministryId,
        cycleId: availabilityCheck.cycleId,
        confirmed:
          sql<number>`count(*) filter (where ${availabilityCheck.state} = 'confirmed')`.mapWith(
            Number,
          ),
        asked: count(),
      })
      .from(availabilityCheck)
      .innerJoin(
        ministryMembership,
        eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
      )
      .where(
        and(
          withChurchIsolation({ table: availabilityCheck, churchId }),
          withChurchIsolation({ table: ministryMembership, churchId }),
          inArray(ministryMembership.ministryId, ministryIds),
          inArray(availabilityCheck.cycleId, cycleIds),
          eq(ministryMembership.status, 'active'),
          isNull(availabilityCheck.withdrawnAt),
        ),
      )
      .groupBy(ministryMembership.ministryId, availabilityCheck.cycleId)
      .orderBy(
        asc(ministryMembership.ministryId),
        asc(availabilityCheck.cycleId),
      );
  }

  async listCycleStaffing({
    churchId,
    visibleTo,
    cycleLimit,
    tx,
  }: ListCycleStaffingInput): Promise<CycleStaffingRow[]> {
    // A Cycle has no Ministry to filter by, so its name and dates are hidden here
    // from a caller who may see no Schedule at all.
    const { access, permission } = visibleTo;
    const heldIn = access.conditionsFor({ permission });
    if (heldIn.length === 0) return [];
    const client = getClient({ db: this.db, tx });
    const recent = await client
      .select({ id: cycle.id })
      .from(cycle)
      .where(
        and(
          withChurchIsolation({ table: cycle, churchId }),
          inArray(cycle.state, ['open', 'past']),
        ),
      )
      .orderBy(desc(cycle.startDate), desc(cycle.id))
      .limit(cycleLimit);
    if (recent.length === 0) return [];
    const cycleIds = recent.map(({ id }) => id);
    const staffing = client
      .select({ cycleId: event.cycleId, ...staffingTotals() })
      .from(shiftRequirement)
      .innerJoin(shift, eq(shift.id, shiftRequirement.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shiftRequirement.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
      .innerJoin(sector, eq(sector.id, shiftRequirement.sectorId))
      .innerJoin(role, eq(role.id, shiftRequirement.roleId))
      .where(
        and(
          this.requirementStaffingScope({
            churchId,
            visible: visibleParticipations(visibleTo),
          }),
          inArray(event.cycleId, cycleIds),
        ),
      )
      .groupBy(event.cycleId)
      .as('staffing');
    const checks = client
      .select({
        cycleId: availabilityCheck.cycleId,
        asked: sql<number>`count(*)::int`.as('asked'),
        answered:
          sql<number>`(count(*) filter (where ${availabilityCheck.state} = 'confirmed'))::int`.as(
            'answered',
          ),
      })
      .from(availabilityCheck)
      .innerJoin(
        ministryMembership,
        eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
      )
      .innerJoin(ministry, eq(ministry.id, ministryMembership.ministryId))
      .where(
        and(
          withChurchIsolation({ table: availabilityCheck, churchId }),
          withChurchIsolation({ table: ministryMembership, churchId }),
          eq(ministryMembership.status, 'active'),
          isNull(availabilityCheck.withdrawnAt),
          isNull(ministry.deletedAt),
          permissionFilter({
            ...visibleTo,
            table: ministryMembership,
            columns: OWN_SCOPE,
          }),
          inArray(availabilityCheck.cycleId, cycleIds),
        ),
      )
      .groupBy(availabilityCheck.cycleId)
      .as('checks');
    const total = (value: SQLWrapper) =>
      sql<number>`coalesce(${value}, 0)`.mapWith(Number);
    return client
      .select({
        cycleId: cycle.id,
        name: cycle.name,
        startDate: cycle.startDate,
        endDate: cycle.endDate,
        needed: total(staffing.needed),
        filled: total(staffing.filled),
        asked: total(checks.asked),
        answered: total(checks.answered),
      })
      .from(cycle)
      .leftJoin(staffing, eq(staffing.cycleId, cycle.id))
      .leftJoin(checks, eq(checks.cycleId, cycle.id))
      .where(
        and(
          withChurchIsolation({ table: cycle, churchId }),
          inArray(cycle.id, cycleIds),
        ),
      )
      .orderBy(asc(cycle.startDate), asc(cycle.id));
  }

  async listMinistryStaffing({
    churchId,
    visibleTo,
    cycleId,
    tx,
  }: ListMinistryStaffingInput): Promise<MinistryStaffingRow[]> {
    return getClient({ db: this.db, tx })
      .select({
        ministryId: ministry.id,
        name: ministry.name,
        ...staffingTotals(),
      })
      .from(shiftRequirement)
      .innerJoin(shift, eq(shift.id, shiftRequirement.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shiftRequirement.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
      .innerJoin(sector, eq(sector.id, shiftRequirement.sectorId))
      .innerJoin(role, eq(role.id, shiftRequirement.roleId))
      .where(
        and(
          this.requirementStaffingScope({
            churchId,
            visible: visibleMinistries(visibleTo),
          }),
          eq(event.cycleId, cycleId),
        ),
      )
      .groupBy(ministry.id, ministry.name)
      .orderBy(
        sql`sum(least(${shiftRequirement.peopleNeeded}, ${assignmentCount({ statuses: ACTIVE_ASSIGNMENT_STATUSES })}))::float / nullif(sum(${shiftRequirement.peopleNeeded}), 0) asc nulls last`,
        asc(ministry.name),
        asc(ministry.id),
      );
  }

  /** Active blocks of Events not cancelled, in live Ministries, Sectors and Roles. */
  private requirementStaffingScope({
    churchId,
    visible,
  }: RequirementStaffingScopeInput): SQL | undefined {
    return and(
      withChurchIsolation({ table: shiftRequirement, churchId }),
      liveEventTimeBlock(),
      isNull(ministry.deletedAt),
      isNull(sector.archivedAt),
      isNull(role.archivedAt),
      visible,
    );
  }

  async lockByEvent({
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
