import {
  availabilityAsk,
  availabilityCheck,
  ministryParticipation,
  outboxMessage,
  unavailableShift,
} from '@church/db';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { asc, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { AvailabilityCheckId } from '@/modules/scheduling/domain/branded-ids/availability-check-id';
import type {
  OpenAvailabilityInput,
  OpenAvailabilityResult,
  OpenedCheck,
} from '@/modules/scheduling/domain/contracts/application/availability-opener';
import type { ParticipationState } from '@/modules/scheduling/domain/entities/ministry-participation';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import {
  buildAvailabilityCheck,
  buildUnavailableShift,
} from '@/seeds/builders/unavailable-shift';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  schedulingTestDb as db,
  resetSchedulingPhase3Db,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { buildDrizzleAvailabilityOpener } from '@/tests/test-support/availability-opener';
import { waitForLockWaiter } from '@/tests/test-support/paused-calls';
import {
  seedInclusion,
  seedRequirement,
  seedRole,
  seedRoleQualification,
  seedShift,
  seedVolunteerMembership,
} from '@/tests/test-support/scheduling-schedule.helpers';

const opener = buildDrizzleAvailabilityOpener({ db });
const unitOfWork = new DrizzleUnitOfWork({ db });
const participationRepository = new DrizzleMinistryParticipationRepository({
  db,
});

const TODAY = '2026-09-02T15:00:00.000Z';
const ASKED_AT = new Date('2026-09-01T15:00:00.000Z');
const CONFIRMED_AT = new Date('2026-09-01T18:00:00.000Z');
const WITHDRAWN_AT = new Date('2026-09-01T20:00:00.000Z');

const ANA_CHECK = '7a1c0f2e-0b1d-4c3e-8a5f-000000000001';
const RUI_CHECK = '7a1c0f2e-0b1d-4c3e-8a5f-000000000002';
const OTTO_CHECK = '7a1c0f2e-0b1d-4c3e-8a5f-000000000003';
const OTTO_PUBLISHED_CHECK = '7a1c0f2e-0b1d-4c3e-8a5f-000000000004';
const OTTO_ENDED_CHECK = '7a1c0f2e-0b1d-4c3e-8a5f-000000000005';

interface SeedScheduleInput {
  churchId: string;
  ministryId: string;
  roleId: string;
  name: string;
  /** First day of the Cycle's month, `YYYY-MM`. */
  month: string;
  lastDay: string;
  asked: boolean;
  participationState: ParticipationState;
}

/** An Open Cycle whose one served Shift needs `roleId`, at the given stage. */
async function seedSchedule({
  churchId,
  ministryId,
  roleId,
  name,
  month,
  lastDay,
  asked,
  participationState,
}: SeedScheduleInput) {
  const { id: cycleId } = await createSchedulingPhase3Cycle({
    churchId,
    name,
    startDate: new Date(`${month}-01T00:00:00.000Z`),
    endDate: new Date(`${month}-${lastDay}T00:00:00.000Z`),
    state: 'open',
  });
  const start = new Date(`${month}-06T12:00:00.000Z`);
  const end = new Date(`${month}-06T14:00:00.000Z`);
  const graph = await createSchedulingPhase3EventGraph({
    churchId,
    cycleId,
    ministryId,
    title: `${name} service`,
    start,
    end,
    status: 'scheduled',
  });
  await seedInclusion({
    churchId,
    participationId: graph.participation.id,
    eventTimeBlockId: graph.eventTimeBlock.id,
  });
  const shift = await seedShift({
    churchId,
    participationId: graph.participation.id,
    eventTimeBlockId: graph.eventTimeBlock.id,
    startTime: start,
    endTime: end,
    label: 'Whole block',
  });
  await seedRequirement({
    churchId,
    participationId: graph.participation.id,
    shiftId: shift.id,
    roleId,
    peopleNeeded: 1,
  });
  await db
    .update(ministryParticipation)
    .set({ state: participationState })
    .where(eq(ministryParticipation.id, graph.participation.id));
  if (asked) {
    await db
      .insert(availabilityAsk)
      .values({ churchId, ministryId, cycleId, askedAt: ASKED_AT });
  }
  return { cycleId, shiftId: shift.id };
}

interface SeedVolunteerInput {
  churchId: string;
  ministryId: string;
  name: string;
  roleId?: string;
}

async function seedVolunteer({
  churchId,
  ministryId,
  name,
  roleId,
}: SeedVolunteerInput) {
  const { membership } = await seedVolunteerMembership({
    churchId,
    ministryId,
    name,
    email: `${name}@test.com`,
  });
  if (roleId) {
    await seedRoleQualification({
      churchId,
      membershipId: membership.id,
      roleId,
    });
  }
  return membership.id;
}

/**
 * One Ministry whose Shifts need Teacher, with Schedules at every stage:
 * September asked, October asked and assigning, November published,
 * December never asked and August ended. Ana was asked in September; Lena
 * joined later; Rui's September check was withdrawn after he confirmed
 * with one Shift marked; Otto holds no Teacher any more but still has a
 * live September check, and checks in the published and ended Schedules.
 */
async function seedMinistry() {
  const base = await seedSchedulingPhase3Base();
  const churchId = base.churchAId;
  const ministryId = base.ministryAId;
  const teacher = await seedRole({ churchId, ministryId, name: 'Teacher' });
  const schedule = {
    churchId,
    ministryId,
    roleId: teacher.id,
  };
  const september = await seedSchedule({
    ...schedule,
    name: 'September 2026',
    month: '2026-09',
    lastDay: '30',
    asked: true,
    participationState: 'availability_requested',
  });
  const october = await seedSchedule({
    ...schedule,
    name: 'October 2026',
    month: '2026-10',
    lastDay: '31',
    asked: true,
    participationState: 'assigning',
  });
  const november = await seedSchedule({
    ...schedule,
    name: 'November 2026',
    month: '2026-11',
    lastDay: '30',
    asked: true,
    participationState: 'published',
  });
  const december = await seedSchedule({
    ...schedule,
    name: 'December 2026',
    month: '2026-12',
    lastDay: '31',
    asked: false,
    participationState: 'preparing',
  });
  const august = await seedSchedule({
    ...schedule,
    name: 'August 2026',
    month: '2026-08',
    lastDay: '31',
    asked: true,
    participationState: 'availability_requested',
  });

  const volunteer = { churchId, ministryId };
  const ana = await seedVolunteer({
    ...volunteer,
    name: 'ana',
    roleId: teacher.id,
  });
  const lena = await seedVolunteer({
    ...volunteer,
    name: 'lena',
    roleId: teacher.id,
  });
  const rui = await seedVolunteer({
    ...volunteer,
    name: 'rui',
    roleId: teacher.id,
  });
  const otto = await seedVolunteer({ ...volunteer, name: 'otto' });

  await buildAvailabilityCheck({
    db,
    churchId,
    cycleId: september.cycleId,
    ministryMembershipId: ana,
    id: ANA_CHECK,
  });
  await db.insert(availabilityCheck).values({
    id: RUI_CHECK,
    churchId,
    cycleId: september.cycleId,
    ministryMembershipId: rui,
    state: 'confirmed',
    confirmedAt: CONFIRMED_AT,
    withdrawnAt: WITHDRAWN_AT,
  });
  await buildUnavailableShift({
    db,
    churchId,
    availabilityCheckId: RUI_CHECK,
    shiftId: september.shiftId,
  });
  for (const [id, cycleId] of [
    [OTTO_CHECK, september.cycleId],
    [OTTO_PUBLISHED_CHECK, november.cycleId],
    [OTTO_ENDED_CHECK, august.cycleId],
  ] as const) {
    await buildAvailabilityCheck({
      db,
      churchId,
      cycleId,
      ministryMembershipId: otto,
      id,
    });
  }

  return {
    churchId: ChurchId.from(churchId),
    ministryId: MinistryId.from(ministryId),
    september: CycleId.from(september.cycleId),
    october: CycleId.from(october.cycleId),
    november: CycleId.from(november.cycleId),
    december: CycleId.from(december.cycleId),
    august: CycleId.from(august.cycleId),
    septemberShiftId: september.shiftId,
    memberships: { ana, lena, rui, otto },
  };
}

type Seeded = Awaited<ReturnType<typeof seedMinistry>>;

type OpenInTxInput = Omit<OpenAvailabilityInput, 'tx'>;

function openInTx(input: OpenInTxInput) {
  return unitOfWork.run((tx) => opener.open({ ...input, tx }));
}

function everyone({ memberships }: Seeded) {
  return Object.values(memberships);
}

async function checkOf(ministryMembershipId: string, cycleId: string) {
  const rows = await db
    .select()
    .from(availabilityCheck)
    .where(eq(availabilityCheck.ministryMembershipId, ministryMembershipId))
    .orderBy(asc(availabilityCheck.id));
  return rows.find((row) => row.cycleId === cycleId);
}

function byMembership(checks: OpenedCheck[]) {
  return [...checks].sort((left, right) =>
    left.ministryMembershipId.localeCompare(right.ministryMembershipId),
  );
}

/** The result with each Schedule's lists in membership order, which the opener does not promise. */
function inMembershipOrder({ schedules }: OpenAvailabilityResult) {
  return schedules.map((schedule) => ({
    ...schedule,
    created: byMembership(schedule.created),
    reopened: byMembership(schedule.reopened),
    withdrawn: byMembership(schedule.withdrawn),
  }));
}

async function createdCheck(
  ministryMembershipId: string,
  cycleId: string,
): Promise<OpenedCheck> {
  const check = await checkOf(ministryMembershipId, cycleId);
  if (!check) throw new Error(`No check for ${ministryMembershipId}`);
  return {
    checkId: AvailabilityCheckId.from(check.id),
    ministryMembershipId,
  };
}

beforeEach(async () => {
  setTestClock({ instant: parseInstant({ value: TODAY }) });
  await resetSchedulingPhase3Db();
});

afterEach(() => {
  resetClock();
});

describe('availability opener', () => {
  it('creates, reopens and withdraws per still-asking Schedule, and enqueues nothing', async () => {
    const seeded = await seedMinistry();
    const { churchId, ministryId, september, october, memberships } = seeded;

    const result = await openInTx({
      churchId,
      ministryId,
      ministryMembershipIds: everyone(seeded),
      path: 'settle',
    });

    expect(result.schedules).toHaveLength(2);
    expect(inMembershipOrder(result)).toEqual(
      expect.arrayContaining([
        {
          cycleId: september,
          cycleName: 'September 2026',
          created: [await createdCheck(memberships.lena, september)],
          reopened: [
            { checkId: RUI_CHECK, ministryMembershipId: memberships.rui },
          ],
          withdrawn: [
            { checkId: OTTO_CHECK, ministryMembershipId: memberships.otto },
          ],
        },
        {
          cycleId: october,
          cycleName: 'October 2026',
          created: byMembership([
            await createdCheck(memberships.ana, october),
            await createdCheck(memberships.lena, october),
            await createdCheck(memberships.rui, october),
          ]),
          reopened: [],
          withdrawn: [],
        },
      ]),
    );
    expect(await db.select().from(outboxMessage)).toEqual([]);
  });

  it('reopens a withdrawn check as not confirmed yet, keeping its answers', async () => {
    const seeded = await seedMinistry();
    const { churchId, ministryId, memberships } = seeded;

    await openInTx({
      churchId,
      ministryId,
      ministryMembershipIds: [memberships.rui],
      path: 'settle',
    });

    const [check] = await db
      .select()
      .from(availabilityCheck)
      .where(eq(availabilityCheck.id, RUI_CHECK));
    expect(check).toMatchObject({
      state: 'pending',
      confirmedAt: null,
      withdrawnAt: null,
    });
    const answers = await db
      .select({ shiftId: unavailableShift.shiftId })
      .from(unavailableShift)
      .where(eq(unavailableShift.availabilityCheckId, RUI_CHECK));
    expect(answers).toEqual([{ shiftId: seeded.septemberShiftId }]);
  });

  it('withdraws only in still-asking Schedules, keeping the answers state', async () => {
    const seeded = await seedMinistry();
    const { churchId, ministryId, september, november, august, memberships } =
      seeded;

    await openInTx({
      churchId,
      ministryId,
      ministryMembershipIds: [memberships.otto],
      path: 'settle',
    });

    expect(await checkOf(memberships.otto, september)).toMatchObject({
      id: OTTO_CHECK,
      state: 'pending',
      withdrawnAt: new Date(TODAY),
    });
    expect(await checkOf(memberships.otto, november)).toMatchObject({
      withdrawnAt: null,
    });
    expect(await checkOf(memberships.otto, august)).toMatchObject({
      withdrawnAt: null,
    });
  });

  it('opens nothing in a published, an unasked or an ended Schedule', async () => {
    const seeded = await seedMinistry();
    const { churchId, ministryId, november, december, august, memberships } =
      seeded;

    await openInTx({
      churchId,
      ministryId,
      ministryMembershipIds: everyone(seeded),
      path: 'settle',
    });

    for (const cycleId of [november, december, august]) {
      expect(await checkOf(memberships.lena, cycleId)).toBeUndefined();
    }
  });

  it('on the create path only creates the missing checks', async () => {
    const seeded = await seedMinistry();
    const { churchId, ministryId, september, october, memberships } = seeded;

    const result = await openInTx({
      churchId,
      ministryId,
      ministryMembershipIds: everyone(seeded),
      path: 'create',
    });

    expect(result.schedules).toHaveLength(2);
    expect(inMembershipOrder(result)).toEqual(
      expect.arrayContaining([
        {
          cycleId: september,
          cycleName: 'September 2026',
          created: [await createdCheck(memberships.lena, september)],
          reopened: [],
          withdrawn: [],
        },
        {
          cycleId: october,
          cycleName: 'October 2026',
          created: byMembership([
            await createdCheck(memberships.ana, october),
            await createdCheck(memberships.lena, october),
            await createdCheck(memberships.rui, october),
          ]),
          reopened: [],
          withdrawn: [],
        },
      ]),
    );
    expect(await checkOf(memberships.rui, september)).toMatchObject({
      state: 'confirmed',
      withdrawnAt: WITHDRAWN_AT,
    });
    expect(await checkOf(memberships.otto, september)).toMatchObject({
      withdrawnAt: null,
    });
  });

  it('keeps to the one Schedule a caller names', async () => {
    const seeded = await seedMinistry();
    const { churchId, ministryId, september, october, memberships } = seeded;

    const result = await openInTx({
      churchId,
      ministryId,
      cycleId: september,
      ministryMembershipIds: [memberships.lena],
      path: 'settle',
    });

    expect(result.schedules).toEqual([
      {
        cycleId: september,
        cycleName: 'September 2026',
        created: [await createdCheck(memberships.lena, september)],
        reopened: [],
        withdrawn: [],
      },
    ]);
    expect(await checkOf(memberships.lena, october)).toBeUndefined();
  });

  it("writes inside the caller's transaction, so a rollback leaves nothing", async () => {
    const seeded = await seedMinistry();
    const { churchId, ministryId, memberships } = seeded;

    await expect(
      unitOfWork.run(async (tx) => {
        await opener.open({
          churchId,
          ministryId,
          ministryMembershipIds: everyone(seeded),
          path: 'settle',
          tx,
        });
        throw new Error('caller failed later');
      }),
    ).rejects.toThrow('caller failed later');

    const lenaChecks = await db
      .select()
      .from(availabilityCheck)
      .where(eq(availabilityCheck.ministryMembershipId, memberships.lena))
      .orderBy(asc(availabilityCheck.id));
    expect(lenaChecks).toEqual([]);
    expect(await checkOf(memberships.rui, seeded.september)).toMatchObject({
      withdrawnAt: WITHDRAWN_AT,
    });
  });

  it('opens one check when two callers open the same Volunteer at once', async () => {
    const seeded = await seedMinistry();
    const { churchId, ministryId, september, memberships } = seeded;
    const input: OpenInTxInput = {
      churchId,
      ministryId,
      cycleId: september,
      ministryMembershipIds: [memberships.lena],
      path: 'settle',
    };

    const results = await Promise.all([openInTx(input), openInTx(input)]);

    const created = results.flatMap(({ schedules }) =>
      schedules.flatMap((schedule) => schedule.created),
    );
    expect(created).toEqual([await createdCheck(memberships.lena, september)]);
  });

  it('waits out a Publish holding the Schedule lock, then opens nothing', async () => {
    const seeded = await seedMinistry();
    const { churchId, ministryId, september, memberships } = seeded;
    let releasePublish = () => {};
    const publishMayCommit = new Promise<void>((resolve) => {
      releasePublish = resolve;
    });
    let reportLocked = () => {};
    const locked = new Promise<void>((resolve) => {
      reportLocked = resolve;
    });
    const publish = unitOfWork.run(async (tx) => {
      const participations = await participationRepository.lockSchedule({
        churchId,
        ministryId,
        cycleId: september,
        tx,
      });
      for (const participation of participations) {
        await participationRepository.updateState({
          churchId,
          participationId: participation.id,
          state: 'published',
          tx,
        });
      }
      reportLocked();
      await publishMayCommit;
    });
    await locked;

    const opening = openInTx({
      churchId,
      ministryId,
      cycleId: september,
      ministryMembershipIds: [memberships.lena],
      path: 'settle',
    });
    await waitForLockWaiter();
    releasePublish();
    await publish;

    expect(await opening).toEqual({ schedules: [] });
    expect(await checkOf(memberships.lena, september)).toBeUndefined();
  });
});
