import { appConfig } from '@church/app-config';
import {
  churchModule,
  cycle,
  eventTimeBlock,
  identityAudit,
  runtimeConfiguration,
  timedJob,
  user,
} from '@church/db';
import { m } from '@church/i18n/messages';
import { resetClock, setTestClock, toDate } from '@lunalabs/time';
import { and, asc, eq, sql } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  actionsOf,
  after,
  auditsOf,
  buildBlock,
  buildModuleChurches,
  buildServingMinistry,
  buildWaitingChurches,
  CHURCH,
  DAY_MS,
  dataRetentionTo,
  dateAfter,
  expectAuditTellsTheState,
  HOUR_MS,
  holdChurchLock,
  MINUTE_MS,
  moduleCalls,
  NO_DATA_RETENTION,
  NO_RETENTION_MARKS,
  NOW,
  OTHER_CHURCH,
  SEEDED_TRIAL,
  stateOf,
} from '@/tests/test-support/church-modules';
import { LAUNCH_PRICES, rangePricesOf } from '@/tests/test-support/price-table';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

let server: UserHeaderApp;
const { read, change, turn, cancel } = moduleCalls(() => server);

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

/** False in a test whose Church starts without a record, or loses its User. */
let auditTellsAll = true;

beforeEach(async () => {
  auditTellsAll = true;
  setTestClock({ instant: NOW });
  server.logLines.length = 0;
  await truncateAll();
  await buildModuleChurches();
});

afterEach(async () => {
  resetClock();
  if (auditTellsAll) await expectAuditTellsTheState();
  await expectAuditTellsTheState(OTHER_CHURCH);
});

/** At the launch price for Olga, Ada, Abe and Pat's Member Range. */
const PRICED = {
  listPriceReais: 50,
  rangePrices: rangePricesOf(LAUNCH_PRICES),
  ...SEEDED_TRIAL,
  ...NO_DATA_RETENTION,
  free: null,
};
const UNLOCKED = { locked: false, lockWaiting: false };
const ON = {
  module: 'scheduling',
  isOn: true,
  turningOff: null,
  ...UNLOCKED,
  ...PRICED,
};
const OFF = {
  module: 'scheduling',
  isOn: false,
  turningOff: null,
  ...UNLOCKED,
  ...PRICED,
  // Off on 01/11/2026: 12 months, and never on a 1st.
  ...dataRetentionTo('2027-11-02'),
};
const RANGE = { memberCount: 4, memberRange: { from: 0, upTo: 150 } };
/** Accepted by the seed builder; Ada, an Admin, may not accept them. */
const TERMS = {
  version: '1',
  isAccepted: true,
  mayAccept: false,
  announced: null,
};

/** What a Scheduling operation answers Ada: the gate, seen from outside. */
async function schedulingAnswers() {
  const res = await server.call({
    as: 'ada',
    church: CHURCH,
    method: 'GET',
    path: '/caller-capabilities',
  });
  return res.json().modulesOn;
}

describe('reading the Modules', () => {
  it('answers each Module and nothing waiting', async () => {
    const res = await read();

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      ...RANGE,
      modules: [ON],
      openCycles: [],
      terms: TERMS,
      turnOnBlocked: false,
    });
  });

  it('reads a Module with no record as off', async () => {
    await db.delete(churchModule).where(eq(churchModule.churchId, CHURCH));

    expect((await read()).json().modules).toEqual([
      { ...OFF, dataRetention: null },
    ]);

    expect((await turn({ isOn: true })).json().modules).toEqual([ON]);
    expect((await stateOf())?.isOn).toBe(true);
    expect(await actionsOf()).toEqual([['module_turned_on', 'ada']]);
    auditTellsAll = false;
  });

  it('names every Open Cycle that has not ended in the Church’s own day, earliest first', async () => {
    // 01:30 UTC on the 2nd is still the 1st in São Paulo.
    setTestClock({ instant: after(15.5 * HOUR_MS) });
    const build = (name: string, dates: [string, string], state = 'open') =>
      db.insert(cycle).values({
        churchId: CHURCH,
        name,
        startDate: new Date(`${dates[0]}Z`),
        endDate: new Date(`${dates[1]}Z`),
        state: state as 'open',
      });
    await build('Outubro', ['2026-10-01', '2026-10-31']);
    await build('Hoje', ['2026-11-01', '2026-11-01']);
    await build('Novembro', ['2026-11-02', '2026-11-30']);
    await build('Dezembro', ['2026-12-01', '2026-12-31'], 'draft');
    await build('Janeiro', ['2027-01-01', '2027-01-31']);
    await db.insert(cycle).values({
      churchId: OTHER_CHURCH,
      name: 'Alheio',
      startDate: new Date('2026-11-01Z'),
      endDate: new Date('2026-11-30Z'),
      state: 'open',
    });

    expect((await read()).json().openCycles).toEqual([
      { name: 'Hoje', endDate: '2026-11-01' },
      { name: 'Novembro', endDate: '2026-11-30' },
      { name: 'Janeiro', endDate: '2027-01-31' },
    ]);
  });
});

describe('a change with nothing running', () => {
  it('turns it off in the same answer, for that Church alone, and audits who and when', async () => {
    const res = await turn({ isOn: false });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      ...RANGE,
      modules: [OFF],
      openCycles: [],
      terms: TERMS,
      turnOnBlocked: false,
    });
    expect(await stateOf()).toEqual({
      churchId: CHURCH,
      module: 'scheduling',
      isOn: false,
      changedAt: toDate({ instant: NOW }),
      offRequestedAt: null,
      offAppliesNotBefore: null,
      offLatestAt: null,
      offRequestedById: null,
      offKind: 'requested',
      lockedSince: null,
      lockRequestedAt: null,
      lockLatestAt: null,
      ...NO_RETENTION_MARKS,
    });
    expect(await auditsOf()).toEqual([
      expect.objectContaining({
        churchId: CHURCH,
        actorId: 'ada',
        subjectId: null,
        action: 'module_turned_off',
        details: { module: 'scheduling' },
        timestamp: toDate({ instant: NOW }),
      }),
    ]);
    expect(await schedulingAnswers()).toEqual([]);
    expect((await stateOf(OTHER_CHURCH))?.isOn).toBe(true);
  });

  it('turns it on again, and audits it', async () => {
    await turn({ isOn: false });
    setTestClock({ instant: after(HOUR_MS) });

    const res = await turn({ as: 'olga', isOn: true });

    expect(res.json().modules).toEqual([ON]);
    expect(await stateOf()).toMatchObject({
      isOn: true,
      changedAt: dateAfter(HOUR_MS),
    });
    expect(await actionsOf()).toEqual([
      ['module_turned_off', 'ada'],
      ['module_turned_on', 'olga'],
    ]);
    expect(await schedulingAnswers()).toEqual(['scheduling']);
  });

  it.each([
    true,
    false,
  ])('changes and audits nothing when it already is so (on: %s)', async (isOn) => {
    if (!isOn) await turn({ isOn });
    const before = [await stateOf(), await auditsOf()];
    setTestClock({ instant: after(HOUR_MS) });

    const res = await turn({ as: 'abe', isOn });

    expect(res.statusCode).toBe(200);
    expect(res.json().modules).toEqual([isOn ? ON : OFF]);
    expect([await stateOf(), await auditsOf()]).toEqual(before);
  });

  it.each([
    'kids',
    'core',
    'billing',
  ])('refuses %s, and with it every other change asked for', async (module) => {
    const res = await change({
      changes: [
        { module: 'scheduling', isOn: false },
        { module, isOn: true },
      ],
    });

    expect([res.statusCode, res.json().error]).toEqual([
      422,
      'MODULE_NOT_SWITCHABLE',
    ]);
    expect((await stateOf())?.isOn).toBe(true);
    expect(await auditsOf()).toEqual([]);
    const rows = await db
      .select()
      .from(churchModule)
      .where(
        and(eq(churchModule.churchId, CHURCH), eq(churchModule.module, module)),
      );
    expect(rows).toEqual([]);
  });

  it.each([
    ['no change', []],
    [
      'one Module asked both ways',
      [
        { module: 'scheduling', isOn: false },
        { module: 'scheduling', isOn: true },
      ],
    ],
  ])('refuses %s', async (_what, changes) => {
    const res = await change({ changes });

    expect([res.statusCode, res.json().error]).toEqual([
      422,
      'VALIDATION_ERROR',
    ]);
    expect((await stateOf())?.isOn).toBe(true);
  });
});

const minutes = (count: number) => count * MINUTE_MS;

/** Asks for the turn-off at this minute: `waits` while a block runs, else `off`. */
async function askedAt(minute: number) {
  setTestClock({ instant: after(minutes(minute)) });
  const res = await turn({ isOn: false });
  expect(res.statusCode).toBe(200);
  const [module] = res.json().modules;
  if (!module.isOn) return 'off';
  expect(module.turningOff).not.toBeNull();
  return 'waits';
}

/** A block from the 60th to the 120th minute after `NOW`. */
const BLOCK = { start: minutes(60), end: minutes(120) };

describe('what counts as a running time block', () => {
  it.each([
    [59, 'off'],
    [60, 'waits'],
    [61, 'waits'],
    [119, 'waits'],
    [120, 'off'],
    [121, 'off'],
  ])('a block nobody serves, from its start to its end: at minute %i, %s', async (minute, answer) => {
    await buildBlock(BLOCK);

    expect(await askedAt(minute)).toBe(answer);
  });

  it.each([
    [14, 'off'],
    [15, 'waits'],
    [16, 'waits'],
    [149, 'waits'],
    [150, 'off'],
    [151, 'off'],
  ])('from the widest Prep to the widest Wrap-up of two Ministries: at minute %i, %s', async (minute, answer) => {
    const { id: blockId } = await buildBlock(BLOCK);
    await buildServingMinistry({
      name: 'Louvor',
      blockId,
      prepMinutes: 45,
      wrapUpMinutes: 5,
    });
    await buildServingMinistry({
      name: 'Som',
      blockId,
      prepMinutes: 15,
      wrapUpMinutes: 30,
    });

    expect(await askedAt(minute)).toBe(answer);
  });

  it.each([
    [14, 'off'],
    [15, 'waits'],
    [149, 'waits'],
    [150, 'off'],
  ])('with Volunteer Scheduling locked, still from its Prep to its Wrap-up: at minute %i, %s (spec #1552)', async (minute, answer) => {
    const { id: blockId } = await buildBlock(BLOCK);
    await buildServingMinistry({
      name: 'Louvor',
      blockId,
      prepMinutes: 45,
      wrapUpMinutes: 30,
    });
    // Locked is on: Core still asks Scheduling for its Prep and Wrap-up.
    await db
      .update(churchModule)
      .set({ lockedSince: toDate({ instant: NOW }) })
      .where(eq(churchModule.churchId, CHURCH));

    expect(await askedAt(minute)).toBe(answer);
  });

  it('never with the Prep of a Ministry that serves another block', async () => {
    await buildBlock(BLOCK);
    const { id: later } = await buildBlock({
      start: minutes(600),
      end: minutes(660),
    });
    await buildServingMinistry({
      name: 'Louvor',
      blockId: later,
      prepMinutes: 45,
      wrapUpMinutes: 45,
    });

    expect(await askedAt(30)).toBe('off');
  });

  it.each([
    ['one of a Draft Cycle', { cycleState: 'draft' }, 'waits'],
    ['a hidden one', { isHidden: true }, 'waits'],
    ['one of a draft Event', { eventStatus: 'draft' }, 'waits'],
    ['a cancelled one', { blockStatus: 'cancelled' }, 'off'],
    ['one of a cancelled Event', { eventStatus: 'cancelled' }, 'off'],
    ['one of another Church', { churchId: OTHER_CHURCH }, 'off'],
  ] as const)('%s', async (_what, block, answer) => {
    await buildBlock({ ...BLOCK, ...block });

    expect(await askedAt(90)).toBe(answer);
  });
});

describe('a turn-off while a block runs', () => {
  beforeEach(async () => {
    await buildBlock({ start: minutes(-30), end: minutes(30) });
  });

  const WAITING = {
    module: 'scheduling',
    isOn: true,
    ...UNLOCKED,
    ...PRICED,
    turningOff: {
      kind: 'requested',
      requestedAt: '2026-11-01T10:00:00.000Z',
      // During the Trial: only the running block holds it.
      appliesNotBefore: '2026-11-01T10:00:00.000Z',
      latestAt: '2026-11-02T10:00:00.000Z',
    },
  };

  it('waits, stays on, and says since when and until when at the latest', async () => {
    const res = await turn({ isOn: false });

    expect(res.statusCode).toBe(200);
    expect(res.json().modules).toEqual([WAITING]);
    expect((await read()).json().modules).toEqual([WAITING]);
    expect(await schedulingAnswers()).toEqual(['scheduling']);
    expect(await stateOf()).toMatchObject({
      isOn: true,
      offRequestedAt: toDate({ instant: NOW }),
      offLatestAt: dateAfter(DAY_MS),
      offRequestedById: 'ada',
    });
    expect(await auditsOf()).toEqual([
      expect.objectContaining({
        actorId: 'ada',
        action: 'module_turn_off_requested',
        details: {
          module: 'scheduling',
          appliesNotBefore: '2026-11-01T10:00:00.000Z',
          latestAt: '2026-11-02T10:00:00.000Z',
        },
        timestamp: toDate({ instant: NOW }),
      }),
    ]);
  });

  it.each([
    true,
    false,
  ])('is left alone by anyone who asks again (on: %s), even once nothing runs', async (isOn) => {
    await turn({ isOn: false });
    const before = [await stateOf(), await auditsOf()];

    for (const minute of [10, 60]) {
      setTestClock({ instant: after(minutes(minute)) });
      const res = await turn({ as: 'abe', isOn });
      expect(res.statusCode).toBe(200);
      expect(res.json().modules).toEqual([WAITING]);
    }

    expect([await stateOf(), await auditsOf()]).toEqual(before);
  });
});

describe('cancelling a turn-off', () => {
  const runningNow = () =>
    buildBlock({ start: minutes(-30), end: minutes(30) });

  it('keeps it on, says nothing waits any more, and audits who', async () => {
    await runningNow();
    await turn({ isOn: false });
    const { changedAt } = (await stateOf()) ?? {};
    setTestClock({ instant: after(minutes(5)) });

    const res = await cancel({ as: 'abe' });

    expect([res.statusCode, res.body]).toEqual([204, '']);
    expect((await read()).json().modules).toEqual([ON]);
    expect(await stateOf()).toEqual({
      churchId: CHURCH,
      module: 'scheduling',
      isOn: true,
      changedAt,
      offRequestedAt: null,
      offAppliesNotBefore: null,
      offLatestAt: null,
      offRequestedById: null,
      offKind: 'requested',
      lockedSince: null,
      lockRequestedAt: null,
      lockLatestAt: null,
      ...NO_RETENTION_MARKS,
    });
    expect(await auditsOf()).toEqual([
      expect.objectContaining({ action: 'module_turn_off_requested' }),
      expect.objectContaining({
        actorId: 'abe',
        action: 'module_turn_off_cancelled',
        details: { module: 'scheduling' },
        timestamp: dateAfter(minutes(5)),
      }),
    ]);
  });

  it('still does once its latest time has passed, until it applies', async () => {
    await runningNow();
    await turn({ isOn: false });
    setTestClock({ instant: after(2 * DAY_MS) });

    expect((await cancel()).statusCode).toBe(204);
    expect((await stateOf())?.isOn).toBe(true);
  });

  it.each([
    true,
    false,
  ])('answers 409 with nothing waiting, and never turns it on (on: %s)', async (isOn) => {
    if (!isOn) await turn({ isOn });
    const before = [await stateOf(), await auditsOf()];

    const res = await cancel();

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      error: 'MODULE_TURN_OFF_NOT_PENDING',
      message: m.error_module_turn_off_not_pending({}, { locale: 'pt-BR' }),
    });
    expect([await stateOf(), await auditsOf()]).toEqual(before);
  });

  it('answers 409 for another Church’s, and leaves it waiting', async () => {
    await runningNow();
    await turn({ isOn: false });

    const res = await cancel({ as: 'bea', church: OTHER_CHURCH });

    expect(res.statusCode).toBe(409);
    expect((await stateOf())?.offRequestedById).toBe('ada');
  });

  it.each(['kids', 'core'])('refuses %s', async (module) => {
    const res = await cancel({ module });

    expect([res.statusCode, res.json().error]).toEqual([
      422,
      'MODULE_NOT_SWITCHABLE',
    ]);
  });
});

const PINO_ERROR = 50;

const waitErrors = () =>
  server.logLines
    .filter(({ msg }) => msg?.includes('module_turn_off_max_wait'))
    .map(({ level, msg }) => ({ level, msg }));

const setMaxWait = (value: unknown) =>
  db.execute(
    sql`insert into ${runtimeConfiguration} (code, value) values ('module_turn_off_max_wait', ${JSON.stringify(value)}::jsonb) on conflict (code) do update set value = excluded.value`,
  );

const latestAt = async () =>
  (await read()).json().modules[0].turningOff?.latestAt;

describe('the longest wait, a platform setting', () => {
  beforeEach(async () => {
    await buildBlock({ start: minutes(-30), end: minutes(30) });
  });

  it('is 24 hours with no row, and logs nothing', async () => {
    await turn({ isOn: false });

    expect(await latestAt()).toBe('2026-11-02T10:00:00.000Z');
    expect(waitErrors()).toEqual([]);
  });

  it('is the hours of the row, and changing it leaves a waiting turn-off alone', async () => {
    await setMaxWait(3);
    await turn({ isOn: false });
    await setMaxWait(48);

    expect(await latestAt()).toBe('2026-11-01T13:00:00.000Z');
    expect(waitErrors()).toEqual([]);
  });

  it('is the hours of the row up to a year, 8760', async () => {
    await setMaxWait(8760);
    await turn({ isOn: false });

    expect(await latestAt()).toBe('2027-11-01T10:00:00.000Z');
    expect(waitErrors()).toEqual([]);
  });

  it.each([
    0,
    -1,
    1.5,
    8761,
    '48',
    'soon',
    null,
  ])('is 24 hours, with an error logged, for %j', async (value) => {
    await setMaxWait(value);

    await turn({ isOn: false });

    expect(await latestAt()).toBe('2026-11-02T10:00:00.000Z');
    expect(waitErrors()).toEqual([
      {
        level: PINO_ERROR,
        msg: '[ChurchModules] module_turn_off_max_wait is not a whole number of hours from 1 to 8760; using 24',
      },
    ]);
  });
});

/** One tick of the server's own Timed work, with every job it runs. */
const runTimedWork = () =>
  server.root.timedWork.runner.runDue({ logError: () => {} });

const jobRow = async () =>
  (await db.select().from(timedJob)).find(
    ({ name }) => name === 'modules.apply-turn-offs',
  );

describe('a waiting turn-off takes effect', () => {
  it('at the first run after the block ends, named after who asked', async () => {
    await buildBlock({ start: minutes(-30), end: minutes(30) });
    await turn({ as: 'abe', isOn: false });

    setTestClock({ instant: after(minutes(29)) });
    await runTimedWork();
    expect(await stateOf()).toMatchObject({
      isOn: true,
      offRequestedById: 'abe',
    });

    setTestClock({ instant: after(minutes(30)) });
    await runTimedWork();

    expect(await stateOf()).toEqual({
      churchId: CHURCH,
      module: 'scheduling',
      isOn: false,
      changedAt: dateAfter(minutes(30)),
      offRequestedAt: null,
      offAppliesNotBefore: null,
      offLatestAt: null,
      offRequestedById: null,
      offKind: 'requested',
      lockedSince: null,
      lockRequestedAt: null,
      lockLatestAt: null,
      ...NO_RETENTION_MARKS,
    });
    expect((await auditsOf()).at(-1)).toMatchObject({
      actorId: 'abe',
      action: 'module_turned_off',
      details: { module: 'scheduling' },
      timestamp: dateAfter(minutes(30)),
    });
    expect(await actionsOf()).toHaveLength(2);
    expect(await schedulingAnswers()).toEqual([]);
    expect((await stateOf(OTHER_CHURCH))?.isOn).toBe(true);
  });

  it('once who asked has deleted their account, with no audit row', async () => {
    auditTellsAll = false;
    await buildBlock({ start: minutes(-30), end: minutes(30) });
    await turn({ as: 'abe', isOn: false });
    // What an Account deletion leaves: the link set null (spec #1545, section 6).
    await db
      .update(churchModule)
      .set({ offRequestedById: null })
      .where(
        and(
          eq(churchModule.churchId, CHURCH),
          eq(churchModule.module, 'scheduling'),
        ),
      );

    setTestClock({ instant: after(minutes(30)) });
    await runTimedWork();

    expect(await stateOf()).toMatchObject({
      isOn: false,
      changedAt: dateAfter(minutes(30)),
      offRequestedAt: null,
    });
    expect(await actionsOf()).toEqual([['module_turn_off_requested', 'abe']]);
  });

  it('at its latest time, even with a block still running', async () => {
    await buildBlock({ start: minutes(-30), end: 3 * DAY_MS });
    await turn({ isOn: false });

    setTestClock({ instant: after(DAY_MS - MINUTE_MS) });
    await runTimedWork();
    expect((await stateOf())?.isOn).toBe(true);

    setTestClock({ instant: after(DAY_MS) });
    await runTimedWork();
    expect((await stateOf())?.isOn).toBe(false);
  });

  it('follows a block moved meanwhile, later or earlier', async () => {
    const { id } = await buildBlock({ start: minutes(-30), end: minutes(30) });
    await turn({ isOn: false });
    const moveTo = (start: number, end: number) =>
      db
        .update(eventTimeBlock)
        .set({ startTime: dateAfter(start), endTime: dateAfter(end) })
        .where(eq(eventTimeBlock.id, id));

    await moveTo(minutes(-30), minutes(90));
    setTestClock({ instant: after(minutes(31)) });
    await runTimedWork();
    expect((await stateOf())?.isOn).toBe(true);

    await moveTo(minutes(120), minutes(180));
    setTestClock({ instant: after(minutes(32)) });
    await runTimedWork();
    expect((await stateOf())?.isOn).toBe(false);
  });

  it('never by itself: a Module nobody asked to turn off stays on', async () => {
    await buildBlock({ start: minutes(-30), end: minutes(30) });
    await turn({ isOn: false });
    await cancel();

    setTestClock({ instant: after(2 * DAY_MS) });
    await runTimedWork();

    expect((await stateOf())?.isOn).toBe(true);
    expect(await jobRow()).toMatchObject({ attempts: 0 });
  });

  it('with no audit row when the User who asked is gone', async () => {
    auditTellsAll = false;
    await buildBlock({ start: minutes(-30), end: minutes(30) });
    await turn({ as: 'abe', isOn: false });
    // The audit's link to a User refuses a delete (spec #1545): its row goes first.
    await db.delete(identityAudit).where(eq(identityAudit.actorId, 'abe'));
    await db.delete(user).where(eq(user.id, 'abe'));

    setTestClock({ instant: after(minutes(30)) });
    await runTimedWork();

    expect(await stateOf()).toMatchObject({
      isOn: false,
      changedAt: dateAfter(minutes(30)),
    });
    expect(await auditsOf()).toEqual([]);
    expect(await jobRow()).toMatchObject({ attempts: 0, lastError: null });
  });

  it('at most once a minute', async () => {
    await runTimedWork();
    await buildBlock({ start: minutes(-30), end: 1 });
    await turn({ isOn: false });

    setTestClock({ instant: after(MINUTE_MS - 1) });
    await runTimedWork();
    expect((await stateOf())?.isOn).toBe(true);

    setTestClock({ instant: after(MINUTE_MS) });
    await runTimedWork();
    expect((await stateOf())?.isOn).toBe(false);
  });

  it('in every Church in one run, whatever waits before it and however many', async () => {
    const { applyBatchSize } = appConfig.moduleTurnOff;
    const churches = await buildWaitingChurches({
      count: 2 * applyBatchSize + 1,
    });
    // Every other one still has a block running.
    const blocked = churches.filter((_id, index) => index % 2 === 0);
    for (const churchId of blocked) {
      await buildBlock({ churchId, start: minutes(-30), end: 2 * DAY_MS });
    }

    await runTimedWork();

    const rows = await db
      .select({ churchId: churchModule.churchId })
      .from(churchModule)
      .where(
        sql`${churchModule.offRequestedAt} is not null and ${churchModule.isOn}`,
      )
      .orderBy(asc(churchModule.churchId));
    expect(rows.map(({ churchId }) => churchId)).toEqual(blocked);
    const off = await db
      .select({ churchId: churchModule.churchId })
      .from(churchModule)
      .where(eq(churchModule.isOn, false));
    expect(off).toHaveLength(applyBatchSize);
    expect(await jobRow()).toMatchObject({ attempts: 0 });
  });

  it('past a Church whose lock is held, which fails alone and is tried again', async () => {
    await buildBlock({ start: minutes(-30), end: minutes(30) });
    await buildBlock({
      churchId: OTHER_CHURCH,
      start: minutes(-30),
      end: minutes(30),
    });
    await turn({ isOn: false });
    // Due after it, so the run meets the held one first.
    setTestClock({ instant: after(minutes(1)) });
    await turn({ as: 'bea', church: OTHER_CHURCH, isOn: false });
    setTestClock({ instant: after(minutes(40)) });

    const release = await holdChurchLock();
    try {
      const began = performance.now();
      await runTimedWork();
      // The test pool's own limit is 15 seconds.
      expect(performance.now() - began).toBeLessThan(10_000);

      expect((await stateOf(OTHER_CHURCH))?.isOn).toBe(false);
      expect((await stateOf())?.isOn).toBe(true);
      expect(await jobRow()).toMatchObject({ attempts: 1 });
    } finally {
      await release();
    }
    setTestClock({ instant: after(minutes(41)) });
    await runTimedWork();

    expect((await stateOf())?.isOn).toBe(false);
    expect(await jobRow()).toMatchObject({ attempts: 0, lastError: null });
  });
});
