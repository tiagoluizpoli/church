import { accessGrant, churchModule } from '@church/db';
import { m } from '@church/i18n/messages';
import {
  type Instant,
  millisecondsBetween,
  parseInstant,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { buildMinistry } from '@/seeds/builders/ministry';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  buildBlock,
  buildModuleChurches,
  buildServingMinistry,
  CHURCH,
  moduleCalls,
  NOW,
  stateOf,
} from '@/tests/test-support/church-modules';
import { countStatementsOf } from '@/tests/test-support/statement-count';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

let server: UserHeaderApp;
/** 12:00 on 10/12 in São Paulo: the seeded Trial ended on 30/11. */
const PAST_TRIAL = parseInstant({ value: '2026-12-10T15:00:00.000Z' });
const { cancel, turn } = moduleCalls(() => server);
let ministryId: string;

/** Igreja's Volunteer Scheduling, read-only since the Lock applied. */
const lockScheduling = () =>
  db
    .update(churchModule)
    .set({ lockedSince: toDate({ instant: NOW }) })
    .where(
      and(
        eq(churchModule.churchId, CHURCH),
        eq(churchModule.module, 'scheduling'),
      ),
    );

/** Billing's automatic turn-off, waiting, as its command writes it. */
const turnOffAutomatically = () =>
  db
    .update(churchModule)
    .set({
      offKind: 'automatic',
      offRequestedAt: toDate({ instant: NOW }),
      offAppliesNotBefore: toDate({ instant: NOW }),
      offLatestAt: toDate({
        instant: parseInstant({ value: '2026-11-02T10:00:00.000Z' }),
      }),
      offRequestedById: null,
    })
    .where(
      and(
        eq(churchModule.churchId, CHURCH),
        eq(churchModule.module, 'scheduling'),
      ),
    );

const schedulingOf = (as = 'ada') =>
  server.call({
    as,
    church: CHURCH,
    method: 'GET',
    path: `/ministries/${ministryId}/scheduling`,
  });

const capabilities = (as = 'ada') =>
  server.call({
    as,
    church: CHURCH,
    method: 'GET',
    path: '/caller-capabilities',
  });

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
  ({ id: ministryId } = await buildMinistry({
    db,
    churchId: CHURCH,
    name: 'Louvor',
  }));
});

afterEach(() => {
  resetClock();
});

describe('a locked Module (spec #1552)', () => {
  it('refuses a Scheduling change before it is asked, 403 MODULE_LOCKED with its sentence', async () => {
    const before = (await schedulingOf()).json();
    await lockScheduling();

    const res = await server.call({
      as: 'ada',
      church: CHURCH,
      method: 'PATCH',
      path: `/ministries/${ministryId}/scheduling`,
      payload: { prepMinutes: 15 },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({
      error: 'MODULE_LOCKED',
      message: m.error_module_locked(),
    });
    expect((await schedulingOf()).json()).toEqual(before);
  });

  it('answers a Scheduling read as with it unlocked', async () => {
    const unlocked = await schedulingOf();
    await lockScheduling();

    const locked = await schedulingOf();

    expect(locked.statusCode).toBe(200);
    expect(locked.json()).toEqual(unlocked.json());
  });

  it('refuses a change of a Ministry outside the caller’s reach as locked too, before its record', async () => {
    await lockScheduling();

    const res = await server.call({
      as: 'pat',
      church: CHURCH,
      method: 'PATCH',
      path: `/ministries/${ministryId}/scheduling`,
      payload: { prepMinutes: 15 },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error).toBe('MODULE_LOCKED');
  });

  it('leaves Core as it was: an Admin still reads and changes Church settings', async () => {
    await lockScheduling();

    const modules = await server.call({
      as: 'ada',
      church: CHURCH,
      method: 'GET',
      path: '/church-settings/modules',
    });

    expect(modules.statusCode).toBe(200);
    expect(modules.json().modules[0]).toMatchObject({
      module: 'scheduling',
      isOn: true,
      locked: true,
      lockWaiting: false,
    });
  });

  it('sends the browser no Scheduling change, and says the Module is locked and still on', async () => {
    const unlocked = (await capabilities()).json();
    await lockScheduling();

    const res = await capabilities();

    expect(res.statusCode).toBe(200);
    const answer = res.json();
    expect(answer.modulesOn).toEqual(['scheduling']);
    expect(answer.moduleLocks).toEqual([
      { module: 'scheduling', locked: true, lockWaiting: false },
    ]);
    const names = (rules: typeof answer.rules) => [
      ...rules.held.map(({ permission }: { permission: string }) => permission),
      ...rules.own,
    ];
    const isSchedulingChange = (name: string) =>
      name.startsWith('scheduling:') && name.endsWith('.change');
    expect(names(answer.rules).filter(isSchedulingChange)).toEqual([]);
    expect(names(answer.rules)).toEqual(
      names(unlocked.rules).filter((name) => !isSchedulingChange(name)),
    );
  });

  it('says a Lock waits, with the Module still changeable', async () => {
    await db
      .update(churchModule)
      .set({
        lockRequestedAt: toDate({ instant: NOW }),
        lockLatestAt: toDate({
          instant: parseInstant({ value: '2026-11-02T10:00:00.000Z' }),
        }),
      })
      .where(eq(churchModule.churchId, CHURCH));

    const answer = (await capabilities()).json();

    expect(answer.moduleLocks).toEqual([
      { module: 'scheduling', locked: false, lockWaiting: true },
    ]);
    expect(
      answer.rules.held.some(
        ({ permission }: { permission: string }) =>
          permission === 'scheduling:ministry-settings.change',
      ),
    ).toBe(true);
  });

  it('reads the capabilities in 2 statements, as before the Lock existed: the lock facts are in the one membership read', async () => {
    // A Church that pays: past the seeded Trial, Volunteer Scheduling on.
    setTestClock({ instant: PAST_TRIAL });
    // 2 on the base branch, before #1805, for an Admin (measured cold and warm).
    const BASE_STATEMENTS = 2;
    const unlocked = await countStatementsOf({ work: () => capabilities() });
    await lockScheduling();
    const locked = await countStatementsOf({ work: () => capabilities() });

    expect(unlocked.result.statusCode).toBe(200);
    expect(locked.result.statusCode).toBe(200);
    expect(unlocked.statements).toBe(BASE_STATEMENTS);
    expect(locked.statements).toBe(BASE_STATEMENTS);
  });
});

describe('cancelling an automatic turn-off (spec #1552)', () => {
  beforeEach(async () => {
    await turnOffAutomatically();
  });

  it.each([
    {
      caller: 'the Owner',
      as: 'olga',
      sentence: m.error_module_turn_off_automatic_billing(),
    },
    {
      caller: 'an Admin',
      as: 'ada',
      sentence: m.error_module_turn_off_automatic(),
    },
    {
      caller: 'an Admin who is Finance too',
      as: 'abe',
      finance: true,
      sentence: m.error_module_turn_off_automatic_billing(),
    },
  ])('is refused to $caller, 409 MODULE_TURN_OFF_AUTOMATIC, the turn-off still waiting', async ({
    as,
    finance,
    sentence,
  }) => {
    if (finance) {
      await db
        .insert(accessGrant)
        .values({ churchId: CHURCH, userId: as, role: 'finance' });
    }

    const res = await cancel({ as });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({
      error: 'MODULE_TURN_OFF_AUTOMATIC',
      message: sentence,
    });
    const [row] = await db
      .select()
      .from(churchModule)
      .where(eq(churchModule.churchId, CHURCH));
    expect(row).toMatchObject({ isOn: true, offKind: 'automatic' });
  });

  it('is not cancelled by asking for on: the Module is on already and the turn-off still waits', async () => {
    const before = await stateOf();

    const res = await turn({ as: 'olga', isOn: true });

    expect(res.statusCode).toBe(200);
    expect(await stateOf()).toEqual(before);
    expect(before).toMatchObject({ isOn: true, offKind: 'automatic' });
  });
});

describe('dated: an automatic turn-off during a vigil (spec #1552, 2027, America/Sao_Paulo)', () => {
  const instant = (value: string) => parseInstant({ value });
  /** A block's start or end, which `buildBlock` counts from `NOW`. */
  const fromNow = (value: string) =>
    millisecondsBetween({ start: NOW, end: instant(value) });
  /** Mon 01/02 00:00 in São Paulo: Billing turns Volunteer Scheduling off. */
  const ASKED = instant('2027-02-01T03:00:00.000Z');
  const runTimedWorkAt = async (at: Instant) => {
    setTestClock({ instant: at });
    await server.root.timedWork.runner.runDue({ logError: () => {} });
  };
  const scheduling = async () => {
    const [row] = await db
      .select()
      .from(churchModule)
      .where(
        and(
          eq(churchModule.churchId, CHURCH),
          eq(churchModule.module, 'scheduling'),
        ),
      );
    return row;
  };

  beforeEach(async () => {
    // The vigil, 22:00 Sun -> 01:00 Mon, served with 30 min Prep and Wrap-up.
    const { id: blockId } = await buildBlock({
      start: fromNow('2027-02-01T01:00:00.000Z'),
      end: fromNow('2027-02-01T04:00:00.000Z'),
    });
    await buildServingMinistry({
      name: 'Intercessão',
      blockId,
      prepMinutes: 30,
      wrapUpMinutes: 30,
    });
    setTestClock({ instant: ASKED });
    await db
      .update(churchModule)
      .set({
        offKind: 'automatic',
        offRequestedAt: toDate({ instant: ASKED }),
        offAppliesNotBefore: toDate({ instant: ASKED }),
        offLatestAt: new Date('2027-02-02T03:00:00.000Z'),
        offRequestedById: null,
      })
      .where(
        and(
          eq(churchModule.churchId, CHURCH),
          eq(churchModule.module, 'scheduling'),
        ),
      );
  });

  it('is refused to the Admin and to the Owner, each with their own sentence, and still applies at 01:30', async () => {
    const admin = await cancel({ as: 'ada' });
    expect(admin.statusCode).toBe(409);
    expect(admin.json()).toEqual({
      error: 'MODULE_TURN_OFF_AUTOMATIC',
      message: m.error_module_turn_off_automatic(),
    });
    const owner = await cancel({ as: 'olga' });
    expect(owner.statusCode).toBe(409);
    expect(owner.json()).toEqual({
      error: 'MODULE_TURN_OFF_AUTOMATIC',
      message: m.error_module_turn_off_automatic_billing(),
    });

    // 01:29: the Wrap-up still runs.
    await runTimedWorkAt(instant('2027-02-01T04:29:00.000Z'));
    expect(await scheduling()).toMatchObject({
      isOn: true,
      offKind: 'automatic',
    });

    // 01:30: the Wrap-up has ended.
    await runTimedWorkAt(instant('2027-02-01T04:30:00.000Z'));
    expect(await scheduling()).toMatchObject({
      isOn: false,
      offRequestedAt: null,
      offKind: 'requested',
    });
  });
});
