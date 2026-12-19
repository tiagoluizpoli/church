import {
  accessGrant,
  event,
  ministryParticipation,
  outboxMessage,
} from '@church/db';
import { fromDate, resetClock, setTestClock } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import type pg from 'pg';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { buildRole, buildSector } from '@/seeds/builders/ministry';
import {
  buildAssignment,
  buildMinistryParticipation,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import { buildVolunteerWithMembership } from '@/seeds/builders/volunteer';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  actionsOf,
  after,
  buildBlock,
  buildModuleChurches,
  buildServingMinistry,
  CHURCH,
  connect,
  DAY_MS,
  dateAfter,
  expectAuditTellsTheState,
  MINUTE_MS,
  moduleCalls,
  NOW,
  stateOf,
} from '@/tests/test-support/church-modules';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

let server: UserHeaderApp;
const { turn, cancel } = moduleCalls(() => server);

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  setTestClock({ instant: NOW });
  await truncateAll();
  await buildModuleChurches();
});

// Whoever came first, the state and the audit tell one story.
afterEach(async () => {
  resetClock();
  await expectAuditTellsTheState();
});

interface WaitForWaitersInput {
  holder: pg.Client;
  count: number;
  /** Part of the waiting statement. */
  query: string;
}

async function waitForWaiters({ holder, count, query }: WaitForWaitersInput) {
  await expect
    .poll(
      async () => {
        // The holder's own transaction would otherwise see one frozen snapshot.
        await holder.query('SELECT pg_stat_clear_snapshot()');
        const { rows } = await holder.query(
          `SELECT count(*)::int AS waiting FROM pg_stat_activity
           WHERE datname = current_database() AND wait_event_type = 'Lock'
             AND query ILIKE $1`,
          [`%${query}%`],
        );
        return rows[0].waiting;
      },
      // Below the 5 seconds the job waits for a lock.
      { timeout: 4_000, interval: 20 },
    )
    .toBe(count);
}

type Racer = () => Promise<unknown>;

/**
 * Holds the Church lock until every racer waits for it, each queued behind the
 * one before, so they overlap for sure and run in the order given.
 */
async function race<T extends Racer[]>(
  ...racers: T
): Promise<{ [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  const holder = await connect();
  try {
    await holder.query('BEGIN');
    await holder.query(
      'SELECT id FROM church WHERE id = $1 FOR NO KEY UPDATE',
      [CHURCH],
    );
    const running: Promise<unknown>[] = [];
    for (const racer of racers) {
      running.push(racer());
      await waitForWaiters({
        holder,
        count: running.length,
        query: 'from "church"%for no key update',
      });
    }
    await holder.query('COMMIT');
    return (await Promise.all(running)) as never;
  } finally {
    await holder.end();
  }
}

/** One run of the server's own Timed work, which fails the test if the job failed. */
const runJob = async () => {
  const errors: string[] = [];
  await server.root.timedWork.runner.runDue({
    logError: (line) => errors.push(line),
  });
  expect(errors).toEqual([]);
};

const runningNow = () =>
  buildBlock({ start: -30 * MINUTE_MS, end: 30 * MINUTE_MS });

/** A turn-off Ada asked for, whose block has ended: the job's next run applies it. */
async function due() {
  await runningNow();
  expect((await turn({ as: 'ada', isOn: false })).statusCode).toBe(200);
  setTestClock({ instant: after(40 * MINUTE_MS) });
}

const codeOf = (res: Awaited<ReturnType<typeof cancel>>) => [
  res.statusCode,
  res.json().error,
];

const NOT_PENDING = [409, 'MODULE_TURN_OFF_NOT_PENDING'];
const ASKED = ['module_turn_off_requested', 'ada'];

describe('1. an Admin turns it off while another cancels', () => {
  it('cancel first, nothing running: it finds nothing, and the Module goes off', async () => {
    const [cancelled, turned] = await race(
      () => cancel({ as: 'abe' }),
      () => turn({ as: 'ada', isOn: false }),
    );

    expect(codeOf(cancelled)).toEqual(NOT_PENDING);
    expect(turned.statusCode).toBe(200);
    expect((await stateOf())?.isOn).toBe(false);
    expect(await actionsOf()).toEqual([['module_turned_off', 'ada']]);
  });

  it('cancel first, a block running: it finds nothing, and the turn-off waits', async () => {
    await runningNow();

    const [cancelled, turned] = await race(
      () => cancel({ as: 'abe' }),
      () => turn({ as: 'ada', isOn: false }),
    );

    expect(codeOf(cancelled)).toEqual(NOT_PENDING);
    expect(turned.json().modules[0].turningOff).not.toBeNull();
    expect((await stateOf())?.offRequestedById).toBe('ada');
    expect(await actionsOf()).toEqual([ASKED]);
  });

  it('turn-off first, a block running: the cancel finds it waiting, and it stays on', async () => {
    await runningNow();

    const [turned, cancelled] = await race(
      () => turn({ as: 'ada', isOn: false }),
      () => cancel({ as: 'abe' }),
    );

    expect(turned.json().modules[0].turningOff).not.toBeNull();
    expect(cancelled.statusCode).toBe(204);
    expect(await stateOf()).toMatchObject({ isOn: true, offRequestedAt: null });
    expect(await actionsOf()).toEqual([
      ASKED,
      ['module_turn_off_cancelled', 'abe'],
    ]);
  });

  it('turn-off first, nothing running: the cancel is told so, and it stays off', async () => {
    const [turned, cancelled] = await race(
      () => turn({ as: 'ada', isOn: false }),
      () => cancel({ as: 'abe' }),
    );

    expect(turned.statusCode).toBe(200);
    expect(codeOf(cancelled)).toEqual(NOT_PENDING);
    expect((await stateOf())?.isOn).toBe(false);
    expect(await actionsOf()).toEqual([['module_turned_off', 'ada']]);
  });
});

describe('2. the job applies it while an Admin cancels', () => {
  it('cancel first: it stays on, and the job changes nothing', async () => {
    await due();

    const [cancelled] = await race(() => cancel({ as: 'abe' }), runJob);

    expect(cancelled.statusCode).toBe(204);
    expect(await stateOf()).toMatchObject({ isOn: true, offRequestedAt: null });
    expect(await actionsOf()).toEqual([
      ASKED,
      ['module_turn_off_cancelled', 'abe'],
    ]);
  });

  it('job first: the cancel is told so, and it stays off', async () => {
    await due();

    const [, cancelled] = await race(runJob, () => cancel({ as: 'abe' }));

    expect(codeOf(cancelled)).toEqual(NOT_PENDING);
    expect(await stateOf()).toMatchObject({
      isOn: false,
      changedAt: dateAfter(40 * MINUTE_MS),
    });
    expect(await actionsOf()).toEqual([ASKED, ['module_turned_off', 'ada']]);
  });
});

describe('2b. two servers apply the same turn-off at once', () => {
  let other: UserHeaderApp;

  beforeAll(async () => {
    other = await startUserHeaderApp();
  });

  afterAll(async () => {
    await other.app.close();
  });

  /** One server's run of Timed work, answering the errors it logged. */
  const runOn = (app: () => UserHeaderApp) => async () => {
    const errors: string[] = [];
    await app().root.timedWork.runner.runDue({
      logError: (line) => errors.push(line),
    });
    return errors;
  };

  it.each([
    ['this', 'the other'],
    ['the other', 'this'],
  ])('%s server first: one change, one audit row', async (first) => {
    await due();
    const thisRun = runOn(() => server);
    const otherRun = runOn(() => other);
    const [firstRun, secondRun] =
      first === 'this' ? [thisRun, otherRun] : [otherRun, thisRun];

    // The first run holds at the lock past its run limit, so the second
    // server takes the stale claim and runs too.
    const errors = await race(firstRun, async () => {
      setTestClock({ instant: after(51 * MINUTE_MS) });
      return secondRun();
    });

    expect(errors).toEqual([[], []]);
    expect(await stateOf()).toMatchObject({
      isOn: false,
      offRequestedAt: null,
    });
    expect(await actionsOf()).toEqual([ASKED, ['module_turned_off', 'ada']]);
  });
});

describe('3. two Admins confirm the same change', () => {
  it.each([
    ['ada', 'abe'],
    ['abe', 'ada'],
  ])('off with nothing running, %s before %s: one change, one audit row', async (first, second) => {
    const answers = await race(
      () => turn({ as: first, isOn: false }),
      () => turn({ as: second, isOn: false }),
    );

    expect(answers.map((res) => res.statusCode)).toEqual([200, 200]);
    expect((await stateOf())?.isOn).toBe(false);
    expect(await actionsOf()).toEqual([['module_turned_off', first]]);
  });

  it.each([
    ['ada', 'abe'],
    ['abe', 'ada'],
  ])('off with a block running, %s before %s: one wait, in the first one’s name', async (first, second) => {
    await runningNow();

    const answers = await race(
      () => turn({ as: first, isOn: false }),
      () => turn({ as: second, isOn: false }),
    );

    expect(answers.map((res) => res.statusCode)).toEqual([200, 200]);
    expect(answers[1].json()).toEqual(answers[0].json());
    expect((await stateOf())?.offRequestedById).toBe(first);
    expect(await actionsOf()).toEqual([['module_turn_off_requested', first]]);
  });

  it.each([
    ['ada', 'abe'],
    ['abe', 'ada'],
  ])('on, %s before %s: one change, one audit row', async (first, second) => {
    await turn({ as: 'olga', isOn: false });

    const answers = await race(
      () => turn({ as: first, isOn: true }),
      () => turn({ as: second, isOn: true }),
    );

    expect(answers.map((res) => res.statusCode)).toEqual([200, 200]);
    expect((await stateOf())?.isOn).toBe(true);
    expect(await actionsOf()).toEqual([
      ['module_turned_off', 'olga'],
      ['module_turned_on', first],
    ]);
  });
});

describe('4. a Schedule is published while the Module goes off', () => {
  /** A Schedule ready to publish, in a Cycle whose one block is days away. */
  async function buildSchedule() {
    const start = after(6 * DAY_MS);
    const block = await buildBlock({
      start: 6 * DAY_MS,
      end: 6 * DAY_MS + 60 * MINUTE_MS,
    });
    const ministryId = await buildServingMinistry({
      name: 'Louvor',
      blockId: block.id,
      prepMinutes: 0,
      wrapUpMinutes: 0,
    });
    const inMinistry = { db, churchId: CHURCH, ministryId };
    const role = await buildRole({ ...inMinistry, name: 'Voz' });
    const { volunteer } = await buildVolunteerWithMembership({
      ...inMinistry,
      name: 'Vera',
      email: 'vera@modules.test',
      roleIds: [role.id],
    });
    const participation = await buildMinistryParticipation({
      ...inMinistry,
      eventId: block.eventId,
      state: 'assigning',
      // Already served, by the Ministry's own builder.
      eventTimeBlockIds: [],
    });
    const inSchedule = {
      db,
      churchId: CHURCH,
      participationId: participation.id,
    };
    const shift = await buildShift({
      ...inSchedule,
      eventTimeBlockId: block.id,
      start,
      end: fromDate({ date: block.endTime }),
      label: 'Manhã',
    });
    const sector = await buildSector({ ...inMinistry, name: 'Palco' });
    const inShift = { ...inSchedule, shiftId: shift.id, roleId: role.id };
    const requirement = await buildShiftRequirement({
      ...inShift,
      sectorId: sector.id,
      peopleNeeded: 1,
    });
    await buildAssignment({
      ...inShift,
      shiftRequirementId: requirement.id,
      volunteerId: volunteer.id,
      status: 'pending',
    });
    const [inCycle] = await db
      .select({ cycleId: event.cycleId })
      .from(event)
      .where(eq(event.id, block.eventId));
    const publish = () =>
      server.call({
        as: 'olga',
        church: CHURCH,
        method: 'POST',
        path: `/assign/cycles/${inCycle?.cycleId}/publish?ministryId=${ministryId}`,
        payload: { confirmBelowFull: true },
      });
    return { publish, participationId: participation.id };
  }

  async function participationState(id: string) {
    const [row] = await db
      .select({ state: ministryParticipation.state })
      .from(ministryParticipation)
      .where(eq(ministryParticipation.id, id));
    return row?.state;
  }

  const queuedMessages = () => db.select().from(outboxMessage);

  it('past its check when the Module goes off: it is saved', async () => {
    const { publish, participationId } = await buildSchedule();
    const holder = await connect();
    try {
      await holder.query('BEGIN');
      await holder.query(
        'SELECT id FROM ministry_participation WHERE id = $1 FOR UPDATE',
        [participationId],
      );
      const publishing = publish();
      await waitForWaiters({
        holder,
        count: 1,
        query: 'from "ministry_participation"%for no key update',
      });

      expect((await turn({ isOn: false })).json().modules[0].isOn).toBe(false);
      await holder.query('COMMIT');

      const published = await publishing;
      expect([published.statusCode, published.json().published]).toEqual([
        200,
        true,
      ]);
    } finally {
      await holder.end();
    }
    expect(await participationState(participationId)).toBe('published');
    expect((await stateOf())?.isOn).toBe(false);
    expect(await actionsOf()).toEqual([['module_turned_off', 'ada']]);
  });

  it('checked before the turn-off commits: it is saved, and the Module goes off', async () => {
    const { publish, participationId } = await buildSchedule();
    const holder = await connect();
    try {
      // The turn-off writes the state, then waits here to write its audit.
      await holder.query('BEGIN');
      await holder.query('LOCK TABLE identity_audit IN SHARE MODE');
      const turning = turn({ isOn: false });
      await waitForWaiters({ holder, count: 1, query: 'identity_audit' });

      expect((await publish()).json().published).toBe(true);
      await holder.query('COMMIT');

      expect((await turning).statusCode).toBe(200);
    } finally {
      await holder.end();
    }
    expect(await participationState(participationId)).toBe('published');
    expect((await stateOf())?.isOn).toBe(false);
  });

  it('started once it is off: MODULE_OFF, and nothing is written', async () => {
    const { publish, participationId } = await buildSchedule();

    const [published] = await race(async () => {
      await turn({ isOn: false });
      return publish();
    });

    expect(codeOf(published)).toEqual([403, 'MODULE_OFF']);
    expect(await participationState(participationId)).toBe('assigning');
    expect(await queuedMessages()).toEqual([]);
  });
});

describe('5. an Admin loses that role while asking', () => {
  const dismiss = (userId: string) => () =>
    server.call({
      as: 'olga',
      church: CHURCH,
      method: 'DELETE',
      path: `/people/m-${userId}/access-roles`,
      payload: { role: 'admin', ministryId: null },
    });

  it('lost first: the turn-off is refused, and nothing changes', async () => {
    const [lost, turned] = await race(dismiss('ada'), () =>
      turn({ as: 'ada', isOn: false }),
    );

    expect(lost.statusCode).toBe(200);
    expect(codeOf(turned)).toEqual([403, 'FORBIDDEN']);
    expect((await stateOf())?.isOn).toBe(true);
    expect(await actionsOf()).toEqual([['access_role_revoked', 'olga']]);
  });

  it('asked first: it goes off', async () => {
    const [turned, lost] = await race(
      () => turn({ as: 'ada', isOn: false }),
      dismiss('ada'),
    );

    expect([turned.statusCode, lost.statusCode]).toEqual([200, 200]);
    expect((await stateOf())?.isOn).toBe(false);
  });

  it('lost first: the cancel is refused, and the turn-off still waits', async () => {
    await runningNow();
    await turn({ as: 'ada', isOn: false });

    const [, cancelled] = await race(dismiss('abe'), () =>
      cancel({ as: 'abe' }),
    );

    expect(codeOf(cancelled)).toEqual([403, 'FORBIDDEN']);
    expect((await stateOf())?.offRequestedById).toBe('ada');
    const grants = await db
      .select()
      .from(accessGrant)
      .where(
        and(eq(accessGrant.churchId, CHURCH), eq(accessGrant.userId, 'abe')),
      );
    expect(grants).toEqual([]);
  });
});

describe('6. an Admin asks for it on while the job applies a turn-off', () => {
  it('asked first: it cancels nothing, and the Module goes off', async () => {
    await due();

    const [asked] = await race(() => turn({ as: 'abe', isOn: true }), runJob);

    expect(asked.json().modules[0].turningOff).not.toBeNull();
    expect((await stateOf())?.isOn).toBe(false);
    expect(await actionsOf()).toEqual([ASKED, ['module_turned_off', 'ada']]);
  });

  it('job first: it was off, so it is turned on as asked', async () => {
    await due();

    await race(runJob, () => turn({ as: 'abe', isOn: true }));

    expect((await stateOf())?.isOn).toBe(true);
    expect(await actionsOf()).toEqual([
      ASKED,
      ['module_turned_off', 'ada'],
      ['module_turned_on', 'abe'],
    ]);
  });
});
