import {
  assignment,
  availabilityAsk,
  availabilityCheck,
  church,
  cycle,
  event,
  eventTimeBlock,
  ministry,
  ministryMembership,
  ministryMembershipRole,
  ministryParticipation,
  role,
  shift,
  shiftRequirement,
  unavailableShift,
  user,
  volunteer,
} from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import {
  type CalendarDay,
  fromDate,
  now,
  parseCalendarDay,
} from '@lunalabs/time';
import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  ne,
  not,
  sql,
} from 'drizzle-orm';
import { alias, type PgSelect } from 'drizzle-orm/pg-core';
import type { AvailabilityCheckId } from '../../domain/branded-ids/availability-check-id';
import type { ShiftId } from '../../domain/branded-ids/shift-id';
import type {
  ActiveMinistryMembership,
  AskRecordRow,
  AvailabilityCheckRepository,
  CheckContext,
  CheckMarkCountRow,
  CheckShiftOfCheckRow,
  CheckShiftRow,
  CheckStateCountRow,
  ConfirmCheckInput,
  CountChecksByVolunteerInput,
  CreateAskRecordInput,
  CreateChecksInput,
  GetCheckContextInput,
  ListActiveMembershipsInput,
  ListAskedCycleIdsInput,
  ListCheckShiftsByChecksInput,
  ListCheckShiftsInput,
  ListChecksByCycleInput,
  ListChecksByVolunteerInput,
  ListEligibleMembershipsInput,
  ListMembershipChecksInput,
  ListMinistryLeaderVolunteerIdsInput,
  MembershipCheckRow,
  MinistryLeaderRow,
  MovedCheckRow,
  MoveWithdrawnChecksInput,
  RelevantShiftTotalRow,
  ReopenChecksInput,
  RoleWithoutHolderRow,
  ScheduleScopeInput,
  ServedShiftRow,
  SetAnswerByInput,
  StampRemindedInput,
  WithdrawChecksInput,
} from '../../domain/contracts/infrastructure/availability-check.repository';
import { PUBLISHED_ASSIGNMENT_STATUSES } from '../../domain/entities/assignment';
import type { AvailabilityCheck } from '../../domain/entities/availability-check';
import { mapAvailabilityCheck } from '../mappers/availability-check.mapper';
import type {
  DrizzleAvailabilityCheckRepositoryInput,
  SelectActiveMembershipsInput,
  ShareLockMembershipsInput,
} from './drizzle-availability-check.repository.types';
import { shiftHasOpenSpot } from './shift-open-spot';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { EventId } from '@/modules/core/domain/branded-ids/event-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import {
  getClient,
  withChurchIsolation,
} from '@/modules/core/infrastructure/repositories/helpers';
import { liveEventTimeBlock } from '@/modules/core/infrastructure/repositories/live-event-time-block';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** A check that can still be answered: not withdrawn, on an active Ministry Membership (joined by the caller). */
export const actionable = () =>
  and(
    isNull(availabilityCheck.withdrawnAt),
    eq(ministryMembership.status, 'active'),
  );

/** A Volunteer's own checks that still matter: actionable, outside Past Cycles (membership and Cycle joined by the caller). */
const ofVolunteer = ({ churchId, volunteerId }: CountChecksByVolunteerInput) =>
  and(
    eq(ministryMembership.volunteerId, volunteerId),
    ne(cycle.state, 'past'),
    actionable(),
    withChurchIsolation({ table: availabilityCheck, churchId }),
  );

/** In a transaction, waits out a concurrent removal and re-reads the membership after it. */
function shareLockMembershipsInTx<Query extends PgSelect>({
  query,
  tx,
}: ShareLockMembershipsInput<Query>) {
  return tx ? query.for('share', { of: ministryMembership }) : query;
}

export class DrizzleAvailabilityCheckRepository
  implements AvailabilityCheckRepository
{
  constructor({ db }: DrizzleAvailabilityCheckRepositoryInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  /** Each ShiftRequirement of a Shift the Ministry serves in the Cycle. */
  private servedRequirements({
    churchId,
    ministryId,
    cycleId,
    tx,
  }: ScheduleScopeInput) {
    // Distinct (Shift, Role) pairs: the planner builds the set once instead of per join row.
    return getClient({ db: this.db, tx })
      .selectDistinct({
        shiftId: shiftRequirement.shiftId,
        roleId: shiftRequirement.roleId,
      })
      .from(shiftRequirement)
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shiftRequirement.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(shift, eq(shift.id, shiftRequirement.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .where(
        and(
          withChurchIsolation({ table: shiftRequirement, churchId }),
          eq(ministryParticipation.ministryId, ministryId),
          eq(event.cycleId, cycleId),
          liveEventTimeBlock(),
        ),
      )
      .as('served_requirement');
  }

  async listEligibleMemberships({
    ministryMembershipIds,
    ...input
  }: ListEligibleMembershipsInput): Promise<ActiveMinistryMembership[]> {
    const db = getClient({ db: this.db, tx: input.tx });
    const served = this.servedRequirements(input);
    const holdsNeededRole = exists(
      db
        .select({ roleId: served.roleId })
        .from(ministryMembershipRole)
        .innerJoin(served, eq(served.roleId, ministryMembershipRole.roleId))
        .where(
          eq(
            ministryMembershipRole.ministryMembershipId,
            ministryMembership.id,
          ),
        ),
    );

    return this.selectActiveMemberships({
      ...input,
      filter: and(
        holdsNeededRole,
        ministryMembershipIds &&
          inArray(ministryMembership.id, ministryMembershipIds),
      ),
    });
  }

  async listAskedCycleIds({
    churchId,
    ministryId,
    tx,
  }: ListAskedCycleIdsInput): Promise<CycleId[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({ cycleId: cycle.id })
      .from(availabilityAsk)
      .innerJoin(cycle, eq(cycle.id, availabilityAsk.cycleId))
      .where(
        and(
          withChurchIsolation({ table: availabilityAsk, churchId }),
          eq(availabilityAsk.ministryId, ministryId),
          eq(cycle.state, 'sent'),
        ),
      )
      .orderBy(asc(cycle.id));
    return rows.map((row) => row.cycleId as CycleId);
  }

  async listMembershipChecks({
    churchId,
    cycleId,
    ministryMembershipIds,
    tx,
  }: ListMembershipChecksInput): Promise<MembershipCheckRow[]> {
    if (ministryMembershipIds.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .select({
        checkId: availabilityCheck.id,
        ministryMembershipId: availabilityCheck.ministryMembershipId,
        withdrawnAt: availabilityCheck.withdrawnAt,
      })
      .from(availabilityCheck)
      .where(
        and(
          withChurchIsolation({ table: availabilityCheck, churchId }),
          eq(availabilityCheck.cycleId, cycleId),
          inArray(
            availabilityCheck.ministryMembershipId,
            ministryMembershipIds,
          ),
        ),
      )
      .orderBy(asc(availabilityCheck.id));
    return rows.map((row) => ({
      checkId: row.checkId as AvailabilityCheckId,
      ministryMembershipId: row.ministryMembershipId,
      withdrawn: row.withdrawnAt !== null,
    }));
  }

  async reopenChecks({
    churchId,
    checkIds,
    tx,
  }: ReopenChecksInput): Promise<AvailabilityCheckId[]> {
    if (checkIds.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .update(availabilityCheck)
      .set({ state: 'pending', confirmedAt: null, withdrawnAt: null })
      .where(
        and(
          withChurchIsolation({ table: availabilityCheck, churchId }),
          inArray(availabilityCheck.id, checkIds),
          isNotNull(availabilityCheck.withdrawnAt),
        ),
      )
      .returning({ id: availabilityCheck.id });
    return rows.map((row) => row.id as AvailabilityCheckId);
  }

  async moveWithdrawnChecks({
    churchId,
    cycleId,
    ministryMembershipIds,
    tx,
  }: MoveWithdrawnChecksInput): Promise<MovedCheckRow[]> {
    if (ministryMembershipIds.length === 0) return [];
    const db = getClient({ db: this.db, tx });
    const target = alias(ministryMembership, 'target_membership');
    // list-order: DISTINCT ON the target membership keeps its latest withdrawn check
    const latest = await db
      .selectDistinctOn([target.id], {
        checkId: availabilityCheck.id,
        ministryMembershipId: target.id,
        fromMinistryMembershipId: ministryMembership.id,
      })
      .from(target)
      .innerJoin(
        ministryMembership,
        and(
          eq(ministryMembership.volunteerId, target.volunteerId),
          eq(ministryMembership.ministryId, target.ministryId),
          ne(ministryMembership.id, target.id),
        ),
      )
      .innerJoin(
        availabilityCheck,
        and(
          eq(availabilityCheck.ministryMembershipId, ministryMembership.id),
          eq(availabilityCheck.cycleId, cycleId),
          isNotNull(availabilityCheck.withdrawnAt),
        ),
      )
      .where(
        and(
          withChurchIsolation({ table: target, churchId }),
          inArray(target.id, ministryMembershipIds),
        ),
      )
      .orderBy(
        asc(target.id),
        desc(availabilityCheck.withdrawnAt),
        desc(availabilityCheck.id),
      );
    const moved: MovedCheckRow[] = [];
    for (const row of latest) {
      const [updated] = await db
        .update(availabilityCheck)
        .set({ ministryMembershipId: row.ministryMembershipId })
        .where(
          and(
            withChurchIsolation({ table: availabilityCheck, churchId }),
            eq(availabilityCheck.id, row.checkId),
            isNotNull(availabilityCheck.withdrawnAt),
          ),
        )
        .returning({ id: availabilityCheck.id });
      if (updated) {
        moved.push({ ...row, checkId: row.checkId as AvailabilityCheckId });
      }
    }
    return moved;
  }

  async withdrawChecks({
    churchId,
    checkIds,
    withdrawnAt,
    tx,
  }: WithdrawChecksInput): Promise<AvailabilityCheckId[]> {
    if (checkIds.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .update(availabilityCheck)
      .set({ withdrawnAt })
      .where(
        and(
          withChurchIsolation({ table: availabilityCheck, churchId }),
          inArray(availabilityCheck.id, checkIds),
          isNull(availabilityCheck.withdrawnAt),
        ),
      )
      .returning({ id: availabilityCheck.id });
    return rows.map((row) => row.id as AvailabilityCheckId);
  }

  async createAskRecord({
    churchId,
    ministryId,
    cycleId,
    askedAt,
    answerBy,
    tx,
  }: CreateAskRecordInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .insert(availabilityAsk)
      .values({ churchId, ministryId, cycleId, askedAt, answerBy });
  }

  /** One Schedule's ask record, by its unique key. */
  private askRecordOf({ churchId, ministryId, cycleId }: ScheduleScopeInput) {
    return and(
      withChurchIsolation({ table: availabilityAsk, churchId }),
      eq(availabilityAsk.ministryId, ministryId),
      eq(availabilityAsk.cycleId, cycleId),
    );
  }

  async findAskRecord(input: ScheduleScopeInput): Promise<AskRecordRow | null> {
    // list-order: one ask per church, ministry and cycle (unique index)
    const [row] = await getClient({ db: this.db, tx: input.tx })
      .select({ lastRemindedAt: availabilityAsk.lastRemindedAt })
      .from(availabilityAsk)
      .where(this.askRecordOf(input));
    if (!row) return null;

    const { lastRemindedAt } = row;
    return {
      lastRemindedAt: lastRemindedAt && fromDate({ date: lastRemindedAt }),
    };
  }

  async setAnswerBy({
    answerBy,
    ...scope
  }: SetAnswerByInput): Promise<boolean> {
    const updated = await getClient({ db: this.db, tx: scope.tx })
      .update(availabilityAsk)
      .set({ answerBy })
      .where(this.askRecordOf(scope))
      .returning({ id: availabilityAsk.id });
    return updated.length > 0;
  }

  async stampReminded({
    remindedAt,
    ...scope
  }: StampRemindedInput): Promise<void> {
    await getClient({ db: this.db, tx: scope.tx })
      .update(availabilityAsk)
      .set({ lastRemindedAt: remindedAt })
      .where(this.askRecordOf(scope));
  }

  async listCheckMarkCounts({
    churchId,
    ministryId,
    cycleId,
    tx,
  }: ScheduleScopeInput): Promise<CheckMarkCountRow[]> {
    const db = getClient({ db: this.db, tx });
    const served = this.servedRequirements({
      churchId,
      ministryId,
      cycleId,
      tx,
    });
    const inCycle = and(
      withChurchIsolation({ table: availabilityCheck, churchId }),
      eq(availabilityCheck.cycleId, cycleId),
    );
    // Starts from the marks, so each mark meets only its own Shift's served Roles.
    const marks = db
      .select({
        availabilityCheckId: unavailableShift.availabilityCheckId,
        markCount: countDistinct(unavailableShift.shiftId).as('mark_count'),
      })
      .from(unavailableShift)
      .innerJoin(
        availabilityCheck,
        eq(availabilityCheck.id, unavailableShift.availabilityCheckId),
      )
      .innerJoin(
        ministryMembershipRole,
        eq(
          ministryMembershipRole.ministryMembershipId,
          availabilityCheck.ministryMembershipId,
        ),
      )
      .innerJoin(
        served,
        and(
          eq(served.shiftId, unavailableShift.shiftId),
          eq(served.roleId, ministryMembershipRole.roleId),
        ),
      )
      .where(inCycle)
      .groupBy(unavailableShift.availabilityCheckId)
      .as('check_marks');

    const rows = await db
      .select({
        availabilityCheckId: availabilityCheck.id,
        unavailableShiftCount: sql<number>`coalesce(${marks.markCount}, 0)`,
      })
      .from(availabilityCheck)
      .innerJoin(
        ministryMembership,
        eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
      )
      .leftJoin(marks, eq(marks.availabilityCheckId, availabilityCheck.id))
      .where(
        and(
          inCycle,
          eq(ministryMembership.ministryId, ministryId),
          isNull(availabilityCheck.withdrawnAt),
        ),
      )
      .orderBy(asc(availabilityCheck.id));

    return rows.map((row) => ({
      availabilityCheckId: row.availabilityCheckId as AvailabilityCheckId,
      unavailableShiftCount: Number(row.unavailableShiftCount),
    }));
  }

  async listRelevantShiftTotals({
    churchId,
    ministryId,
    cycleId,
    tx,
  }: ScheduleScopeInput): Promise<RelevantShiftTotalRow[]> {
    const served = this.servedRequirements({
      churchId,
      ministryId,
      cycleId,
      tx,
    });

    return getClient({ db: this.db, tx })
      .select({
        ministryMembershipId: ministryMembership.id,
        shiftCount: countDistinct(served.shiftId),
      })
      .from(ministryMembership)
      .leftJoin(
        ministryMembershipRole,
        eq(ministryMembershipRole.ministryMembershipId, ministryMembership.id),
      )
      .leftJoin(served, eq(served.roleId, ministryMembershipRole.roleId))
      .where(
        and(
          withChurchIsolation({ table: ministryMembership, churchId }),
          eq(ministryMembership.ministryId, ministryId),
          eq(ministryMembership.status, 'active'),
        ),
      )
      .groupBy(ministryMembership.id)
      .orderBy(asc(ministryMembership.id));
  }

  async findAnswerBy(input: ScheduleScopeInput): Promise<CalendarDay | null> {
    // list-order: one ask per church, ministry and cycle (unique index)
    const [ask] = await getClient({ db: this.db, tx: input.tx })
      .select({ answerBy: availabilityAsk.answerBy })
      .from(availabilityAsk)
      .where(this.askRecordOf(input));
    return ask?.answerBy ? parseCalendarDay({ value: ask.answerBy }) : null;
  }

  async listServedShifts({
    churchId,
    ministryId,
    cycleId,
    tx,
  }: ScheduleScopeInput): Promise<ServedShiftRow[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({
        eventId: event.id,
        eventTimeBlockId: eventTimeBlock.id,
        eventTimeBlockStartsAt: eventTimeBlock.startTime,
        requirementCount: count(shiftRequirement.id),
      })
      .from(shift)
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shift.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .leftJoin(shiftRequirement, eq(shiftRequirement.shiftId, shift.id))
      .where(
        and(
          withChurchIsolation({ table: shift, churchId }),
          eq(ministryParticipation.ministryId, ministryId),
          eq(event.cycleId, cycleId),
          liveEventTimeBlock(),
        ),
      )
      .groupBy(shift.id, event.id, eventTimeBlock.id)
      .orderBy(asc(eventTimeBlock.startTime), asc(shift.id));

    return rows.map((row) => ({
      eventId: row.eventId as EventId,
      eventTimeBlockId: row.eventTimeBlockId as EventTimeBlockId,
      eventTimeBlockStartsAt: fromDate({ date: row.eventTimeBlockStartsAt }),
      flagged: row.requirementCount === 0,
    }));
  }

  async listRolesWithoutHolders(
    input: ScheduleScopeInput,
  ): Promise<RoleWithoutHolderRow[]> {
    const { churchId, ministryId, tx } = input;
    const db = getClient({ db: this.db, tx });
    const served = this.servedRequirements(input);
    const held = exists(
      db
        .select({ roleId: ministryMembershipRole.roleId })
        .from(ministryMembershipRole)
        .innerJoin(
          ministryMembership,
          eq(
            ministryMembership.id,
            ministryMembershipRole.ministryMembershipId,
          ),
        )
        .where(
          and(
            eq(ministryMembershipRole.roleId, role.id),
            withChurchIsolation({ table: ministryMembership, churchId }),
            eq(ministryMembership.ministryId, ministryId),
            eq(ministryMembership.status, 'active'),
          ),
        ),
    );
    const rows = await db
      .select({
        roleId: role.id,
        roleName: role.name,
        shiftCount: countDistinct(served.shiftId),
      })
      .from(served)
      .innerJoin(role, eq(role.id, served.roleId))
      .where(not(held))
      .groupBy(role.id)
      .orderBy(asc(role.name), asc(role.id));

    return rows.map((row) => ({ ...row, roleId: row.roleId as RoleId }));
  }

  listActiveMemberships(
    input: ListActiveMembershipsInput,
  ): Promise<ActiveMinistryMembership[]> {
    return this.selectActiveMemberships(input);
  }

  private async selectActiveMemberships({
    churchId,
    ministryId,
    tx,
    filter,
  }: SelectActiveMembershipsInput): Promise<ActiveMinistryMembership[]> {
    const db = getClient({ db: this.db, tx });
    const query = db
      .select({
        ministryMembershipId: ministryMembership.id,
        volunteerId: ministryMembership.volunteerId,
        userId: volunteer.userId,
        volunteerName: user.name,
      })
      .from(ministryMembership)
      .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
      .innerJoin(user, eq(user.id, volunteer.userId))
      .where(
        and(
          eq(ministryMembership.ministryId, ministryId),
          eq(ministryMembership.status, 'active'),
          withChurchIsolation({ table: ministryMembership, churchId }),
          filter,
        ),
      )
      .orderBy(asc(sql`lower(${user.name})`), asc(ministryMembership.id))
      .$dynamic();
    // Ask waits out a concurrent removal.
    const rows = await shareLockMembershipsInTx({ query, tx });

    return rows.map((row) => ({
      ministryMembershipId: row.ministryMembershipId,
      volunteerId: row.volunteerId as VolunteerId,
      userId: row.userId as UserId,
      volunteerName: row.volunteerName,
    }));
  }

  async listByCycle(
    input: ListChecksByCycleInput,
  ): Promise<AvailabilityCheck[]> {
    const db = getClient({ db: this.db, tx: input.tx });
    const conditions = [
      eq(availabilityCheck.cycleId, input.cycleId),
      isNull(availabilityCheck.withdrawnAt),
      withChurchIsolation({
        table: availabilityCheck,
        churchId: input.churchId,
      }),
    ];

    if (input.ministryMembershipIds && input.ministryMembershipIds.length > 0) {
      conditions.push(
        inArray(
          availabilityCheck.ministryMembershipId,
          input.ministryMembershipIds,
        ),
      );
    }

    const rows = await db
      .select()
      .from(availabilityCheck)
      .where(and(...conditions))
      .orderBy(asc(availabilityCheck.createdAt), asc(availabilityCheck.id));

    return rows.map(mapAvailabilityCheck);
  }

  async createMany(input: CreateChecksInput): Promise<AvailabilityCheck[]> {
    if (input.checks.length === 0) {
      return [];
    }

    const db = getClient({ db: this.db, tx: input.tx });
    const rows = await db
      .insert(availabilityCheck)
      .values(
        input.checks.map((check) => ({
          churchId: input.churchId,
          cycleId: check.cycleId,
          ministryMembershipId: check.ministryMembershipId,
        })),
      )
      .onConflictDoNothing()
      .returning();

    return rows.map(mapAvailabilityCheck);
  }

  private contextSelection() {
    return {
      check: availabilityCheck,
      volunteerId: ministryMembership.volunteerId,
      ministryId: ministryMembership.ministryId,
      ministryName: ministry.name,
      cycleName: cycle.name,
      answerBy: availabilityAsk.answerBy,
      cycleState: cycle.state,
      timeZone: church.timezone,
    };
  }

  async getCheckContext(input: GetCheckContextInput): Promise<CheckContext> {
    const db = getClient({ db: this.db, tx: input.tx });
    // list-order: one check by primary key
    const query = db
      .select(this.contextSelection())
      .from(availabilityCheck)
      .innerJoin(
        ministryMembership,
        eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
      )
      .innerJoin(ministry, eq(ministry.id, ministryMembership.ministryId))
      .innerJoin(cycle, eq(cycle.id, availabilityCheck.cycleId))
      .innerJoin(church, eq(church.id, availabilityCheck.churchId))
      .leftJoin(
        availabilityAsk,
        and(
          eq(availabilityAsk.churchId, availabilityCheck.churchId),
          eq(availabilityAsk.ministryId, ministryMembership.ministryId),
          eq(availabilityAsk.cycleId, availabilityCheck.cycleId),
        ),
      )
      .where(
        and(
          eq(availabilityCheck.id, input.checkId),
          actionable(),
          withChurchIsolation({
            table: availabilityCheck,
            churchId: input.churchId,
          }),
        ),
      )
      .$dynamic();
    // An answer waits out a concurrent removal.
    const rows = await shareLockMembershipsInTx({ query, tx: input.tx });

    const row = rows[0];
    if (!row) {
      throw new NotFoundError(`Availability check not found: ${input.checkId}`);
    }

    let check = row.check;
    if (input.tx && input.lockForAnswer) {
      // list-order: locks one check by primary key
      const [locked] = await db
        .select()
        .from(availabilityCheck)
        .where(
          and(
            eq(availabilityCheck.id, input.checkId),
            withChurchIsolation({
              table: availabilityCheck,
              churchId: input.churchId,
            }),
            isNull(availabilityCheck.withdrawnAt),
          ),
        )
        .for('update');
      if (!locked)
        throw new NotFoundError(
          `Availability check not found: ${input.checkId}`,
        );
      check = locked;
    }
    return {
      check: mapAvailabilityCheck(check),
      volunteerId: row.volunteerId as VolunteerId,
      ministryId: row.ministryId as MinistryId,
      ministryName: row.ministryName,
      cycleName: row.cycleName,
      readOnly: row.cycleState === 'past',
      answerBy: row.answerBy ? parseCalendarDay({ value: row.answerBy }) : null,
      timeZone: row.timeZone,
    };
  }

  async listByVolunteer(
    input: ListChecksByVolunteerInput,
  ): Promise<CheckContext[]> {
    const db = getClient({ db: this.db, tx: input.tx });
    const rows = await db
      .select(this.contextSelection())
      .from(availabilityCheck)
      .innerJoin(
        ministryMembership,
        eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
      )
      .innerJoin(ministry, eq(ministry.id, ministryMembership.ministryId))
      .innerJoin(cycle, eq(cycle.id, availabilityCheck.cycleId))
      .innerJoin(church, eq(church.id, availabilityCheck.churchId))
      .leftJoin(
        availabilityAsk,
        and(
          eq(availabilityAsk.churchId, availabilityCheck.churchId),
          eq(availabilityAsk.ministryId, ministryMembership.ministryId),
          eq(availabilityAsk.cycleId, availabilityCheck.cycleId),
        ),
      )
      .where(
        and(
          ofVolunteer(input),
          input.state ? eq(availabilityCheck.state, input.state) : undefined,
        ),
      )
      // Enum order puts pending first, by nearest Deadline (undated last) then
      // Cycle start; answered checks follow, most recent Cycle first.
      .orderBy(
        asc(availabilityCheck.state),
        sql`case when ${availabilityCheck.state} = 'pending' then ${availabilityAsk.answerBy} end asc nulls last`,
        sql`case when ${availabilityCheck.state} = 'pending' then ${cycle.startDate} end asc`,
        sql`case when ${availabilityCheck.state} = 'confirmed' then ${cycle.startDate} end desc`,
        asc(availabilityCheck.id),
      );

    return rows.map((row) => ({
      check: mapAvailabilityCheck(row.check),
      volunteerId: row.volunteerId as VolunteerId,
      ministryId: row.ministryId as MinistryId,
      ministryName: row.ministryName,
      cycleName: row.cycleName,
      readOnly: row.cycleState === 'past',
      answerBy: row.answerBy ? parseCalendarDay({ value: row.answerBy }) : null,
      timeZone: row.timeZone,
    }));
  }

  async countByVolunteer(
    input: CountChecksByVolunteerInput,
  ): Promise<CheckStateCountRow[]> {
    // list-order: one row per state: grouped and ordered by it
    return getClient({ db: this.db, tx: input.tx })
      .select({ state: availabilityCheck.state, checkCount: count() })
      .from(availabilityCheck)
      .innerJoin(
        ministryMembership,
        eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
      )
      .innerJoin(cycle, eq(cycle.id, availabilityCheck.cycleId))
      .where(ofVolunteer(input))
      .groupBy(availabilityCheck.state)
      .orderBy(asc(availabilityCheck.state));
  }

  async listCheckShifts({
    checkId,
    ...input
  }: ListCheckShiftsInput): Promise<CheckShiftRow[]> {
    const rows = await this.listCheckShiftsByChecks({
      ...input,
      checkIds: [checkId],
    });
    return rows.map(({ availabilityCheckId: _, ...row }) => row);
  }

  async listCheckShiftsByChecks(
    input: ListCheckShiftsByChecksInput,
  ): Promise<CheckShiftOfCheckRow[]> {
    if (input.checkIds.length === 0) return [];
    const db = getClient({ db: this.db, tx: input.tx });
    const rows = await db
      .select({
        availabilityCheckId: availabilityCheck.id,
        shiftId: shift.id,
        eventId: event.id,
        eventTitle: event.title,
        startTime: shift.startTime,
        endTime: shift.endTime,
        label: shift.label,
        participationState: ministryParticipation.state,
        openSpot: sql<boolean>`${shiftHasOpenSpot({ at: now() })}`.mapWith(
          Boolean,
        ),
        // Only a published Assignment puts the Volunteer on the schedule.
        assigned:
          sql<boolean>`(${eq(ministryParticipation.state, 'published')} and ${exists(
            db
              .select({ id: assignment.id })
              .from(assignment)
              .where(
                and(
                  eq(assignment.shiftId, shift.id),
                  eq(assignment.volunteerId, ministryMembership.volunteerId),
                  inArray(assignment.status, [
                    ...PUBLISHED_ASSIGNMENT_STATUSES,
                  ]),
                ),
              ),
          )})`.mapWith(Boolean),
      })
      .from(availabilityCheck)
      .innerJoin(
        ministryMembership,
        eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
      )
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.ministryId, ministryMembership.ministryId),
      )
      .innerJoin(
        event,
        and(
          eq(event.id, ministryParticipation.eventId),
          eq(event.cycleId, availabilityCheck.cycleId),
        ),
      )
      .innerJoin(shift, eq(shift.participationId, ministryParticipation.id))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .where(
        and(
          inArray(availabilityCheck.id, input.checkIds),
          // Cancelled work leaves the check: no Shift of a cancelled Event or block.
          liveEventTimeBlock(),
          input.openSpotOnly ? shiftHasOpenSpot({ at: now() }) : undefined,
          input.shifts === 'held-roles'
            ? exists(
                db
                  .select({ id: shiftRequirement.id })
                  .from(shiftRequirement)
                  .innerJoin(
                    ministryMembershipRole,
                    eq(ministryMembershipRole.roleId, shiftRequirement.roleId),
                  )
                  .where(
                    and(
                      eq(shiftRequirement.shiftId, shift.id),
                      eq(
                        ministryMembershipRole.ministryMembershipId,
                        ministryMembership.id,
                      ),
                    ),
                  ),
              )
            : undefined,
          withChurchIsolation({
            table: availabilityCheck,
            churchId: input.churchId,
          }),
        ),
      )
      .orderBy(asc(shift.startTime), asc(shift.id));

    return rows.map((row) => ({
      availabilityCheckId: row.availabilityCheckId as AvailabilityCheckId,
      shiftId: row.shiftId as ShiftId,
      eventId: row.eventId as EventId,
      eventTitle: row.eventTitle,
      startTime: fromDate({ date: row.startTime }),
      endTime: fromDate({ date: row.endTime }),
      label: row.label ?? undefined,
      published: row.participationState === 'published',
      openSpot: row.openSpot,
      assigned: row.assigned,
    }));
  }

  async listMinistryLeaderVolunteerIds(
    input: ListMinistryLeaderVolunteerIdsInput,
  ): Promise<MinistryLeaderRow[]> {
    if (input.ministryIds.length === 0) return [];

    const db = getClient({ db: this.db, tx: input.tx });
    const rows = await db
      .select({
        ministryId: ministryMembership.ministryId,
        volunteerId: ministryMembership.volunteerId,
      })
      .from(ministryMembership)
      .where(
        and(
          inArray(ministryMembership.ministryId, input.ministryIds),
          eq(ministryMembership.ministryAccessLevel, 'leader'),
          eq(ministryMembership.status, 'active'),
          withChurchIsolation({
            table: ministryMembership,
            churchId: input.churchId,
          }),
        ),
      )
      .orderBy(
        asc(ministryMembership.ministryId),
        asc(ministryMembership.volunteerId),
        asc(ministryMembership.id),
      );

    return rows.map((row) => ({
      ministryId: row.ministryId as MinistryId,
      volunteerId: row.volunteerId as VolunteerId,
    }));
  }

  async confirm(input: ConfirmCheckInput): Promise<void> {
    const db = getClient({ db: this.db, tx: input.tx });
    await db
      .update(availabilityCheck)
      .set({ state: 'confirmed', confirmedAt: input.confirmedAt })
      .where(
        and(
          eq(availabilityCheck.id, input.checkId),
          isNull(availabilityCheck.withdrawnAt),
          withChurchIsolation({
            table: availabilityCheck,
            churchId: input.churchId,
          }),
        ),
      );
  }
}
