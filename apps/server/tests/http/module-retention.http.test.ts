import { writeFile } from 'node:fs/promises';
import {
  accessGrant,
  churchModule,
  notification,
  outboxMessage,
  runtimeConfiguration,
} from '@church/db';
import { m } from '@church/i18n/messages';
import { type Instant, resetClock, setTestClock, toDate } from '@lunalabs/time';
import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { RetainOffModuleDataJob } from '@/modules/core/application/retain-off-module-data-job';
import { retentionStatus } from '@/scripts/retention-status';
import { buildChurch } from '@/seeds/builders/church';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { saoPaulo } from '@/tests/test-support/bills';
import {
  buildBlock,
  buildModuleChurches,
  buildPerson,
  buildServingMinistry,
  CHURCH,
  OTHER_CHURCH,
} from '@/tests/test-support/church-modules';
import { insertDueBill } from '@/tests/test-support/overdue-bills';
import { buildRetentionJob } from '@/tests/test-support/retention-job';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

let server: UserHeaderApp;
let job: RetainOffModuleDataJob;
const logged: string[] = [];
const OUTBOX_BATCH = 50;
const THIRD_CHURCH = '95555555-5555-4555-8555-555555555555';
const FOURTH_CHURCH = '96666666-6666-4666-8666-666666666666';
/** Where to keep the dry run's real output for the PR text, when asked. */
const DRY_RUN_OUTPUT = process.env.RETENTION_DRY_RUN_OUTPUT;

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  await truncateAll();
  // Kept by truncateAll: the platform's settings start unset each test.
  await db
    .delete(runtimeConfiguration)
    .where(
      inArray(runtimeConfiguration.code, [
        'module_retention_months',
        'module_retention_paused',
      ]),
    );
  await buildModuleChurches();
  await buildPerson({ key: 'fin', roles: ['finance'] });
  server.emailSender.delivered.length = 0;
  server.emailSender.sent.length = 0;
  logged.length = 0;
  job = buildRetentionJob({ logged });
});

afterEach(() => {
  resetClock();
  vi.restoreAllMocks();
});

/** São Paulo's midnight starting that day. */
const midnight = (day: string) => saoPaulo(`${day} 00:00`);
/** The last minute of that day in São Paulo. */
const lastMinute = (day: string) => saoPaulo(`${day} 23:59`);

async function offSince(
  changedAt: Instant,
  module = 'scheduling',
  churchId = CHURCH,
) {
  await db
    .insert(churchModule)
    .values({
      churchId,
      module,
      isOn: false,
      changedAt: toDate({ instant: changedAt }),
    })
    .onConflictDoUpdate({
      target: [churchModule.churchId, churchModule.module],
      set: { isOn: false, changedAt: toDate({ instant: changedAt }) },
    });
}

async function turnOnAt(changedAt: Instant) {
  await db
    .update(churchModule)
    .set({ isOn: true, changedAt: toDate({ instant: changedAt }) })
    .where(eq(churchModule.churchId, CHURCH));
}

async function setSetting(code: string, value: unknown) {
  const json = sql`${JSON.stringify(value)}::jsonb`;
  await db
    .insert(runtimeConfiguration)
    .values({ code, value: json })
    .onConflictDoUpdate({
      target: runtimeConfiguration.code,
      set: { value: json },
    });
}

const setMonths = (months: unknown) =>
  setSetting('module_retention_months', months);
const setPaused = (paused: unknown) =>
  setSetting('module_retention_paused', paused);

/** Delivers whatever the outbox holds, as the drainer does at that instant. */
async function deliverAt(instant: Instant) {
  setTestClock({ instant });
  return server.root.outboxDrainer.drainOnce({ limit: OUTBOX_BATCH });
}

/** The job run once at that instant, then the outbox delivered. */
async function runAt(instant: Instant, { deliver = true } = {}) {
  setTestClock({ instant });
  await job.run();
  if (deliver) {
    const result = await deliverAt(instant);
    expect(result.failed).toBe(0);
  }
}

type QueuedWarning = {
  kind: string;
  to: string;
  deletionOn: string;
};

/** Every retention warning queued so far, oldest first, one per recipient. */
async function queued(): Promise<QueuedWarning[]> {
  const rows = await db.execute<QueuedWarning>(sql`
    select payload->>'kind' as kind, payload->'to'->>'userId' as "to",
      payload->'data'->>'deletionOn' as "deletionOn"
    from ${outboxMessage}
    where payload->>'kind' in ('module_data_deletion_soon', 'module_data_deletion_week')
    order by created_at, payload->'to'->>'userId'`);
  return rows.rows;
}

/** The warnings queued, by kind and named day, each once for its audience. */
async function warnings() {
  const all = await queued();
  const seen = new Map<string, string[]>();
  for (const { kind, to, deletionOn } of all) {
    const key = `${kind} ${deletionOn}`;
    seen.set(key, [...(seen.get(key) ?? []), to]);
  }
  return [...seen].map(([key, to]) => `${key} → ${to.sort().join(',')}`);
}

const soon = (day: string) => `module_data_deletion_soon ${day} → fin,olga`;
const week = (day: string) => `module_data_deletion_week ${day} → fin,olga`;

/** The dry run at that instant: what the rule says for the Church. */
async function dryRunAt(instant: Instant) {
  return (await retentionStatus({ db, at: instant })).join('\n');
}

const isDueAt = async (instant: Instant) =>
  (await dryRunAt(instant)).includes('would delete');

async function modulesView(instant: Instant) {
  setTestClock({ instant });
  const res = await server.call({
    as: 'olga',
    church: CHURCH,
    method: 'GET',
    path: '/church-settings/modules',
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().modules[0].dataRetention as {
    periodMonths: number;
    toldDeletionOn: string | null;
    deletedOn: string | null;
  };
}

async function marks() {
  const [row] = await db
    .select()
    .from(churchModule)
    .where(eq(churchModule.churchId, CHURCH));
  return row;
}

const dayBefore = (day: string) =>
  new Date(Date.parse(`${day}T12:00:00.000Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);

interface WalkInput {
  first: string;
  last: string;
  due: string;
  /** The day the first warning names: the due day unless it moved. */
  firstNames?: string;
  /** False when the server is down the day before. */
  runBeforeFirst?: boolean;
  runBeforeLast?: boolean;
}

/**
 * The job run the minute before and at the start of each warning day, and the
 * rule read the minute before and at the start of the due day.
 */
async function walk({
  first,
  last,
  due,
  firstNames = due,
  runBeforeFirst = true,
  runBeforeLast = true,
}: WalkInput) {
  const before = (await warnings()).length;
  if (runBeforeFirst) {
    await runAt(lastMinute(dayBefore(first)));
    expect(await warnings()).toHaveLength(before);
  }
  await runAt(midnight(first));
  expect((await warnings()).slice(before)).toEqual([soon(firstNames)]);
  if (runBeforeLast) {
    await runAt(lastMinute(dayBefore(last)));
    expect((await warnings()).slice(before)).toHaveLength(1);
  }
  await runAt(midnight(last));
  expect((await warnings()).slice(before)).toEqual([
    soon(firstNames),
    week(due),
  ]);
  expect(await isDueAt(lastMinute(dayBefore(due)))).toBe(false);
  expect(await isDueAt(midnight(due))).toBe(true);
}

/** Both warnings of the 01/03/2027 turn-off, counted on their days. */
async function bothWarnedFor20270301() {
  await offSince(midnight('2027-03-01'));
  await runAt(midnight('2028-01-31'));
  await runAt(midnight('2028-02-24'));
}

describe('job modules.retain-off-data: the dates (spec #1555, Testing 1)', () => {
  it('off on 1 March: the 1st moves, and Módulos names the day once the first warning counts', async () => {
    await offSince(midnight('2027-03-01'));
    expect(await modulesView(lastMinute('2028-01-30'))).toEqual({
      periodMonths: 12,
      toldDeletionOn: null,
      deletedOn: null,
    });

    await walk({ first: '2028-01-31', last: '2028-02-24', due: '2028-03-02' });

    expect((await marks())?.retentionFirstWarnedAt).toEqual(
      toDate({ instant: midnight('2028-01-31') }),
    );
    expect(await modulesView(midnight('2028-01-31'))).toMatchObject({
      toldDeletionOn: '2028-03-02',
    });
  });

  it('29 February: the deletion day clamps to the 28th', async () => {
    await offSince(saoPaulo('2028-02-29 10:00'));
    await walk({ first: '2029-01-29', last: '2029-02-21', due: '2029-02-28' });
  });

  it('23:30 local is that day, not the next one in UTC', async () => {
    await offSince(saoPaulo('2027-02-28 23:30'));
    await walk({ first: '2028-01-29', last: '2028-02-21', due: '2028-02-28' });
  });

  it('a second warning on a 1st goes the day before', async () => {
    await offSince(saoPaulo('2027-02-08 10:00'));
    await walk({ first: '2028-01-09', last: '2028-01-31', due: '2028-02-08' });
  });

  it('server down over the first warning: sent on return, the day moves', async () => {
    await offSince(midnight('2027-03-01'));
    await walk({
      first: '2028-02-04',
      last: '2028-02-27',
      due: '2028-03-05',
      runBeforeFirst: false,
    });
  });

  it('server down over the second warning: sent on return, the day moves', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'));
    await runAt(midnight('2028-02-27'));

    expect(await warnings()).toEqual([soon('2028-03-02'), week('2028-03-05')]);
    expect(await isDueAt(lastMinute('2028-03-04'))).toBe(false);
    expect(await isDueAt(midnight('2028-03-05'))).toBe(true);
  });

  it('server down on the day: due on the first run after', async () => {
    await bothWarnedFor20270301();

    expect(await isDueAt(saoPaulo('2028-03-03 10:00'))).toBe(true);
  });

  it('already off when this ships: the first run warns, naming 30 days on', async () => {
    await offSince(midnight('2026-12-20'));
    await walk({
      first: '2028-01-10',
      last: '2028-02-02',
      due: '2028-02-09',
      runBeforeFirst: false,
    });
  });

  it('a shorter period before the first warning moves the day earlier', async () => {
    await setMonths(18);
    await offSince(midnight('2027-03-01'));
    await setMonths(12);
    await runAt(midnight('2028-01-15'));

    expect(await warnings()).toEqual([]);
    await walk({ first: '2028-01-31', last: '2028-02-24', due: '2028-03-02' });
  });

  it('a shorter period after the first warning keeps the day', async () => {
    await setMonths(18);
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-08-03'));
    await setMonths(12);
    await runAt(midnight('2028-08-10'));
    await runAt(lastMinute('2028-08-25'));
    await runAt(midnight('2028-08-26'));

    expect(await warnings()).toEqual([soon('2028-09-02'), week('2028-09-02')]);
    expect(await isDueAt(lastMinute('2028-09-01'))).toBe(false);
    expect(await isDueAt(midnight('2028-09-02'))).toBe(true);
  });

  it('a longer period before the first warning: nothing on the 2028 dates', async () => {
    await offSince(midnight('2027-03-01'));
    await setMonths(24);
    await runAt(midnight('2028-01-15'));
    await runAt(midnight('2028-01-31'));
    await runAt(midnight('2028-02-24'));

    expect(await warnings()).toEqual([]);
    expect(await isDueAt(midnight('2028-03-02'))).toBe(false);
    await walk({ first: '2029-01-31', last: '2029-02-23', due: '2029-03-02' });
  });

  it('a longer period after the first warning drops both warnings and counts again', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'));
    await setMonths(24);
    await runAt(midnight('2028-02-15'));

    expect(await modulesView(midnight('2028-02-15'))).toEqual({
      periodMonths: 24,
      toldDeletionOn: null,
      deletedOn: null,
    });
    expect(await marks()).toMatchObject({
      retentionFrom: null,
      retentionFirstWarnedAt: null,
    });
    await runAt(midnight('2028-02-24'));
    expect(await warnings()).toEqual([soon('2028-03-02')]);
    expect(await isDueAt(midnight('2028-03-02'))).toBe(false);

    await walk({ first: '2029-01-31', last: '2029-02-23', due: '2029-03-02' });
    expect(await modulesView(midnight('2029-01-31'))).toMatchObject({
      toldDeletionOn: '2029-03-02',
    });
  });

  it('outbox stuck three days: queued once, counted on delivery, the day moves', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'), { deliver: false });
    await runAt(midnight('2028-02-01'), { deliver: false });
    await runAt(midnight('2028-02-02'), { deliver: false });

    expect(await warnings()).toEqual([soon('2028-03-02')]);
    expect(await modulesView(midnight('2028-02-02'))).toMatchObject({
      toldDeletionOn: null,
    });
    await deliverAt(saoPaulo('2028-02-03 10:00'));
    expect((await marks())?.retentionFirstWarnedAt).toEqual(
      toDate({ instant: saoPaulo('2028-02-03 10:00') }),
    );
    expect(await modulesView(saoPaulo('2028-02-03 10:00'))).toMatchObject({
      toldDeletionOn: '2028-03-04',
    });
    await runAt(lastMinute('2028-02-25'));
    await runAt(midnight('2028-02-26'));
    expect(await warnings()).toEqual([soon('2028-03-02'), week('2028-03-04')]);
    expect(await isDueAt(lastMinute('2028-03-03'))).toBe(false);
    expect(await isDueAt(midnight('2028-03-04'))).toBe(true);
  });

  it('a warning whose Owner bell fails for good never counts, and nothing is ever due', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'), { deliver: false });
    // The Owner's copy fails for good; Finance's arrives.
    await db
      .update(outboxMessage)
      .set({ status: 'failed', lastError: 'planted' })
      .where(sql`${outboxMessage.payload}->'to'->>'userId' = 'olga'`);
    await deliverAt(saoPaulo('2028-02-01 10:00'));

    for (const day of ['2028-02-24', '2028-03-02', '2028-06-01']) {
      await runAt(midnight(day));
    }
    expect(await warnings()).toEqual([
      'module_data_deletion_soon 2028-03-02 → fin,olga',
    ]);
    expect((await marks())?.retentionFirstWarnedAt).toBeNull();
    expect(await isDueAt(midnight('2028-06-01'))).toBe(false);
    expect(await modulesView(midnight('2028-03-02'))).toMatchObject({
      toldDeletionOn: null,
    });
    expect(await dryRunAt(midnight('2028-03-02'))).toContain(
      'first warning: queued 2028-01-31T03:00:00.000Z, not counted yet; 1 copy failed for good',
    );
  });

  it('counted, then the Owner deletes the account: still counted, the next Owner is told', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'));
    // Their Notifications and messages go; the Church passes to a new Owner.
    setTestClock({ instant: midnight('2028-02-01') });
    await db.delete(notification).where(eq(notification.userId, 'olga'));
    await db
      .delete(outboxMessage)
      .where(sql`${outboxMessage.payload}->'to'->>'userId' = 'olga'`);
    await db
      .delete(accessGrant)
      .where(
        and(eq(accessGrant.userId, 'olga'), eq(accessGrant.role, 'owner')),
      );
    await buildPerson({ key: 'nora', roles: ['owner'] });

    await runAt(midnight('2028-02-24'));
    expect(await warnings()).toEqual([
      'module_data_deletion_soon 2028-03-02 → fin',
      'module_data_deletion_week 2028-03-02 → fin,nora',
    ]);
    expect(await isDueAt(midnight('2028-03-02'))).toBe(true);
  });

  it('turned on and off again: the old warnings count for nothing', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'));
    await turnOnAt(midnight('2028-03-01'));
    expect(await isDueAt(midnight('2028-03-02'))).toBe(false);
    await offSince(midnight('2028-04-01'));

    await walk({ first: '2029-03-03', last: '2029-03-26', due: '2029-04-02' });
  });

  it('deleted, turned on, then off again: counts afresh', async () => {
    await offSince(midnight('2028-06-01'));
    await db
      .update(churchModule)
      .set({ dataDeletedAt: toDate({ instant: midnight('2028-03-02') }) })
      .where(eq(churchModule.churchId, CHURCH));

    await walk({ first: '2029-05-03', last: '2029-05-26', due: '2029-06-02' });
  });

  it('a pause lifted after the day: due on the first run after', async () => {
    await bothWarnedFor20270301();
    await setPaused(true);
    await runAt(midnight('2028-03-02'));

    expect(await dryRunAt(midnight('2028-03-02'))).toContain(
      'paused; held: would delete',
    );
    await setPaused(false);
    expect(await isDueAt(midnight('2028-03-10'))).toBe(true);
  });

  it('a pause over the second warning: sent once lifted, the day moves', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'));
    await setPaused(true);
    await runAt(midnight('2028-02-24'));
    expect(await warnings()).toEqual([soon('2028-03-02')]);
    expect(logged).toContain(
      '[ModuleRetention] paused by module_retention_paused: no warning sent, nothing deleted',
    );

    await setPaused(false);
    await runAt(midnight('2028-03-10'));
    expect(await warnings()).toEqual([soon('2028-03-02'), week('2028-03-17')]);
    expect(await isDueAt(lastMinute('2028-03-16'))).toBe(false);
    expect(await isDueAt(midnight('2028-03-17'))).toBe(true);
  });

  it('restore after a turn-on, by the runbook: pause first, read, turn on, lift', async () => {
    // The backup of 28/02, restored on 05/03: both warnings stored, still off.
    await bothWarnedFor20270301();
    await setPaused(true);
    const before = await warnings();
    await runAt(midnight('2028-03-05'));

    expect(await warnings()).toEqual(before);
    expect(await dryRunAt(midnight('2028-03-05'))).toContain(
      'paused; held: would delete',
    );
    await turnOnAt(saoPaulo('2028-03-05 09:00'));
    await setPaused(false);
    await runAt(saoPaulo('2028-03-05 10:00'));
    expect(await warnings()).toEqual(before);
    expect(await dryRunAt(saoPaulo('2028-03-05 10:00'))).toContain(
      'No Church has a paid Module off.',
    );
  });
});

describe('job modules.retain-off-data: every reason to skip (Testing 2)', () => {
  it('a switchable Module with no retention share: no warning, the dry run says so', async () => {
    await offSince(midnight('2027-03-01'), 'planted');
    await runAt(midnight('2028-01-31'));

    expect(await warnings()).toEqual([]);
    expect(await dryRunAt(midnight('2028-03-02'))).toContain(
      'skipped: no-retention-share',
    );
  });

  it('the Module on, or never turned on: nothing', async () => {
    await runAt(midnight('2028-01-31'));
    await offSince(midnight('2027-03-01'));
    await turnOnAt(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'));

    expect(await warnings()).toEqual([]);
    expect(await dryRunAt(midnight('2028-03-02'))).toContain(
      'No Church has a paid Module off.',
    );
  });

  it('a turn-off waiting: on, so nothing', async () => {
    await offSince(midnight('2027-03-01'));
    await db
      .update(churchModule)
      .set({
        isOn: true,
        offRequestedAt: toDate({ instant: midnight('2027-03-01') }),
        offAppliesNotBefore: toDate({ instant: midnight('2027-03-31') }),
      })
      .where(eq(churchModule.churchId, CHURCH));
    await runAt(midnight('2028-01-31'));

    expect(await warnings()).toEqual([]);
  });

  it('already deleted for this time off: a second run the next day does nothing', async () => {
    await bothWarnedFor20270301();
    await db
      .update(churchModule)
      .set({ dataDeletedAt: toDate({ instant: midnight('2028-03-02') }) })
      .where(eq(churchModule.churchId, CHURCH));
    const before = await warnings();
    await runAt(midnight('2028-03-03'));

    expect(await warnings()).toEqual(before);
    expect(await dryRunAt(midnight('2028-03-03'))).toContain(
      'skipped: already-deleted',
    );
    expect(await modulesView(midnight('2028-03-03'))).toMatchObject({
      deletedOn: '2028-03-02',
    });
  });

  it('only one warning counted: not due on the day', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'));

    expect(await dryRunAt(midnight('2028-03-02'))).toContain(
      'would queue the last warning',
    );
  });

  it('both queued, not counted: not due', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'));
    await runAt(midnight('2028-02-24'), { deliver: false });

    expect(await dryRunAt(midnight('2028-03-02'))).toContain(
      'waits: last-warning-not-counted',
    );
  });

  it('warnings counted for an earlier time off count for nothing', async () => {
    await bothWarnedFor20270301();
    await offSince(midnight('2027-03-02'));

    expect(await dryRunAt(midnight('2028-03-03'))).toContain(
      'would queue the first warning',
    );
  });

  it('the day not reached at 23:59 the day before', async () => {
    await bothWarnedFor20270301();

    expect(await dryRunAt(lastMinute('2028-03-01'))).toContain(
      'waits: day-not-reached',
    );
  });

  it.each([
    ['"yes"', 'yes'],
    ['a number', 1],
    ['an object', { paused: true }],
  ])('a pause of %s is unreadable: paused, one error per run', async (_, value) => {
    await offSince(midnight('2027-03-01'));
    await setMonths(12);
    await setPaused(value);
    await runAt(midnight('2028-01-31'));

    expect(await warnings()).toEqual([]);
    expect(logged.filter((line) => line.startsWith('error:'))).toEqual([
      'error: [ModuleRetention] module_retention_paused is neither true nor false; paused',
    ]);
  });

  it.each([
    ['unreadable', 'twelve'],
    ['below 12', 11],
    ['above 60', 61],
    ['not whole', 12.5],
  ])('a period %s means 12, with one error per run', async (_, value) => {
    await setMonths(value);
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'));

    expect(await warnings()).toEqual([soon('2028-03-02')]);
    expect(logged.filter((line) => line.startsWith('error:'))).toEqual([
      'error: [ModuleRetention] module_retention_months is not a whole number of months from 12 to 60; using 12',
    ]);
  });
});

describe('the warnings (Testing 9)', () => {
  it('bell and email to the Owner and Finance under Faturamento, never an Admin, once each', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'));
    await runAt(saoPaulo('2028-01-31 01:00'));

    expect(await queued()).toHaveLength(2);
    const emails = server.emailSender.sent.filter(
      (payload) => payload.kind === 'billing.module-data-deletion',
    );
    expect(emails.map(({ to }) => to).sort()).toEqual([
      'fin@modules.test',
      'olga@modules.test',
    ]);
    for (const as of ['olga', 'fin']) {
      const res = await server.call({
        as,
        church: CHURCH,
        method: 'GET',
        path: '/notifications',
      });
      expect(res.json().items).toMatchObject([
        { kind: 'module_data_deletion_soon', category: 'billing' },
      ]);
    }
    for (const as of ['ada', 'abe', 'pat']) {
      const res = await server.call({
        as,
        church: CHURCH,
        method: 'GET',
        path: '/notifications',
      });
      expect(res.json().items).toEqual([]);
    }
  });

  it('the overdue line only with an overdue Bill (#1806)', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'));
    await insertDueBill({
      churchId: CHURCH,
      month: '2028-01-01',
      dueOn: '2028-01-10',
    });
    await runAt(midnight('2028-02-24'));

    const overdue = m.notification_module_data_deletion_overdue(
      {},
      { locale: 'pt-BR' },
    );
    const texts = server.emailSender.delivered
      .filter(({ payload }) => payload.to === 'olga@modules.test')
      .map(({ request }) => request.text);
    expect(texts).toHaveLength(2);
    expect(texts[0]).not.toContain(overdue);
    expect(texts[1]).toContain(overdue);
  });

  it("a failed email doesn't stop the count: the Owner's bell is stored", async () => {
    await offSince(midnight('2027-03-01'));
    vi.spyOn(server.emailSender, 'deliver').mockRejectedValue(
      new Error('planted: email down'),
    );
    await runAt(midnight('2028-01-31'), { deliver: false });
    await deliverAt(midnight('2028-01-31'));

    expect((await marks())?.retentionFirstWarnedAt).not.toBeNull();
  });

  it("only the Owner's stored bell counts: Finance's alone doesn't", async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'), { deliver: false });
    await db
      .update(outboxMessage)
      .set({ scheduledFor: toDate({ instant: midnight('2029-01-01') }) })
      .where(sql`${outboxMessage.payload}->'to'->>'userId' = 'olga'`);
    await deliverAt(midnight('2028-01-31'));

    expect((await marks())?.retentionFirstWarnedAt).toBeNull();
  });
});

/** Tables the warnings write, or the marks they set, left out of the comparison. */
const WARNING_WRITES = ['outbox_message', 'notification'];
const RETENTION_COLUMNS = [
  'retention_from',
  'retention_deletion_on',
  'retention_first_queued_at',
  'retention_last_queued_at',
  'retention_first_warned_at',
  'retention_last_warned_at',
];

/** Every row of every table, as text, but for what `leaveOut` names. */
async function everyRow({
  leaveOut = [] as string[],
  columns = [] as string[],
}) {
  const tables = await db.execute<{ name: string }>(sql`
    select table_name as name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
    order by table_name`);
  const rows: Record<string, string[]> = {};
  for (const { name } of tables.rows) {
    if (leaveOut.includes(name)) continue;
    const dropped = columns.map((column) => sql` - ${column}`);
    const result = await db.execute<{ row: string }>(
      sql`select (to_jsonb(t)${sql.join(dropped, sql``)})::text as row from ${sql.identifier(name)} t`,
    );
    rows[name] = result.rows.map(({ row }) => row).sort();
  }
  return rows;
}

/** A Ministry's Cycle, Event and block: Scheduling's rows a deletion would take. */
async function someSchedulingRows() {
  const block = await buildBlock({ start: 0, end: 60 * 60 * 1000 });
  await buildServingMinistry({
    name: 'Louvor',
    blockId: block.id,
    prepMinutes: 30,
    wrapUpMinutes: 15,
  });
}

describe('this ticket deletes nothing', () => {
  it('Proof 1: a Church the rule says is due keeps every row through a run', async () => {
    await someSchedulingRows();
    await bothWarnedFor20270301();
    expect(await isDueAt(midnight('2028-03-02'))).toBe(true);
    const before = await everyRow({
      leaveOut: WARNING_WRITES,
      columns: RETENTION_COLUMNS,
    });
    expect(before.ministry_scheduling_settings?.length ?? 0).toBeGreaterThan(0);

    await runAt(midnight('2028-03-02'));
    await runAt(midnight('2028-03-03'));

    expect(
      await everyRow({ leaveOut: WARNING_WRITES, columns: RETENTION_COLUMNS }),
    ).toEqual(before);
  });

  it('Proof 2: the dry run on a due, a paused, a blocked and a failed-warning Church changes no row', async () => {
    await someSchedulingRows();
    await setMonths(12);
    // Due: the first Church, both warnings counted.
    await bothWarnedFor20270301();
    // Failed: the other Church's Owner bell failed for good.
    await offSince(midnight('2027-03-01'), 'scheduling', OTHER_CHURCH);
    await runAt(midnight('2028-02-01'), { deliver: false });
    await db
      .update(outboxMessage)
      .set({ status: 'failed', lastError: 'planted' })
      .where(sql`${outboxMessage.payload}->'to'->>'userId' = 'bea'`);
    // Blocked: a third Church's Module with no retention share.
    await buildChurch({
      db,
      id: THIRD_CHURCH,
      name: 'modules-c',
      slug: 'modules-c',
      timezone: 'America/Sao_Paulo',
    });
    await offSince(midnight('2027-03-01'), 'planted', THIRD_CHURCH);
    // Deleted: a fourth Church's data went in this time off.
    await buildChurch({
      db,
      id: FOURTH_CHURCH,
      name: 'modules-d',
      slug: 'modules-d',
      timezone: 'America/Sao_Paulo',
    });
    await offSince(midnight('2027-01-01'), 'scheduling', FOURTH_CHURCH);
    await db
      .update(churchModule)
      .set({ dataDeletedAt: toDate({ instant: midnight('2028-01-02') }) })
      .where(eq(churchModule.churchId, FOURTH_CHURCH));
    const at = midnight('2028-03-02');
    const before = await everyRow({});

    const due = await dryRunAt(at);
    await setPaused(true);
    const settled = await everyRow({});
    const paused = await dryRunAt(at);

    expect(await everyRow({})).toEqual(settled);
    await db
      .delete(runtimeConfiguration)
      .where(eq(runtimeConfiguration.code, 'module_retention_paused'));
    expect(await everyRow({})).toEqual(before);
    expect(due).toContain('would delete');
    expect(due).toContain('1 copy failed for good');
    expect(due).toContain('skipped: no-retention-share');
    expect(due).toContain('skipped: already-deleted');
    expect(due).toMatch(/ {4}ministry_scheduling_settings: 1\n/);
    expect(paused).toContain('Paused: yes');
    expect(paused).toContain('paused; held: would delete');
    // Names no person: no user's name or email.
    expect(`${due}\n${paused}`).not.toMatch(/\b(olga|fin|ada|abe|pat|bea)\b|@/);
    if (!DRY_RUN_OUTPUT) return;
    await writeFile(
      DRY_RUN_OUTPUT,
      `# operator retention-status, at ${at}\n\n## not paused\n${due}\n\n## paused\n${paused}\n`,
    );
  });
});
