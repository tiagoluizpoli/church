import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import {
  accessGrant,
  assignmentAudit,
  assignmentProposalApplication,
  bill,
  churchModule,
  identityAudit,
  notification,
  outboxMessage,
  runtimeConfiguration,
  transferChurchOwner,
} from '@church/db';
import { m } from '@church/i18n/messages';
import { EmailSendError } from '@lunalabs/email';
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
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import { retentionStatus } from '@/scripts/retention-status';
import { buildChurch } from '@/seeds/builders/church';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { saoPaulo } from '@/tests/test-support/bills';
import {
  buildModuleChurches,
  buildPerson,
  CHURCH,
  holdChurchLock,
  NOW,
  OTHER_CHURCH,
} from '@/tests/test-support/church-modules';
import { insertDueBill } from '@/tests/test-support/overdue-bills';
import { buildRetentionJob } from '@/tests/test-support/retention-job';
import { buildSchedulingChurch } from '@/tests/test-support/scheduling-church';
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

/** No church_module row at all: the Church never turned a paid Module on. */
async function neverTurnedOn() {
  await db.delete(churchModule).where(eq(churchModule.churchId, CHURCH));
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

/** The Owner's waiting warning, given up on at that instant. */
async function failOwnersPending(at: Instant) {
  await db
    .update(outboxMessage)
    .set({
      status: 'failed',
      lastError: 'planted',
      claimedAt: toDate({ instant: at }),
    })
    .where(
      sql`${outboxMessage.payload}->'to'->>'userId' = 'olga' and ${outboxMessage.status} = 'pending'`,
    );
}

interface EmptyFailedInput {
  at: Instant;
  /** How many rows it must have emptied. */
  emptied: number;
}

/** The hourly clean-up's second part, run at that instant. */
async function emptyFailed({ at, emptied }: EmptyFailedInput) {
  await new DrizzleOutboxRepository({ db }).emptyFailedBefore({
    triedBefore: toDate({ instant: at }),
    limit: OUTBOX_BATCH,
    at,
  });
  const rows = await db
    .select({ id: outboxMessage.id })
    .from(outboxMessage)
    .where(sql`${outboxMessage.payload} ? 'emptiedAt'`);
  expect(rows).toHaveLength(emptied);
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
    deletionOn: string | null;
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
      deletionOn: '2028-03-02',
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

  it('server down 30/01 to 31/01, back on 01/02: the warning waits for the 2nd and names the day from it', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(saoPaulo('2028-02-01 08:00'));

    expect(await warnings()).toEqual([]);
    expect(await dryRunAt(saoPaulo('2028-02-01 08:00'))).toContain(
      'waits: first-of-the-month',
    );
    // Wednesday 02/02/2028: 30 days on is Friday 03/03/2028.
    await runAt(midnight('2028-02-02'));
    expect(await warnings()).toEqual([soon('2028-03-03')]);
    expect(await modulesView(midnight('2028-02-02'))).toMatchObject({
      toldDeletionOn: '2028-03-03',
    });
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
    expect(await warnings()).toEqual([soon('2028-09-02')]);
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
      deletionOn: '2029-03-02',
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
    expect(await warnings()).toEqual([soon('2028-03-02')]);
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
      'first warning failed, not stored (queued 2028-01-31T03:00:00.000Z)',
    );
  });

  it.each([
    'first',
    'last',
  ] as const)('an emptied %s warning (#2076) changes no answer: nothing is due, and the dry run still says it failed', async (warning) => {
    await offSince(midnight('2027-03-01'));
    const day = warning === 'first' ? '2028-01-31' : '2028-02-24';
    if (warning === 'last') await runAt(midnight('2028-01-31'));
    await runAt(midnight(day), { deliver: false });
    await failOwnersPending(midnight(day));
    await deliverAt(saoPaulo(`${day} 10:00`));
    const later = midnight('2028-06-02');
    const dryRun = await dryRunAt(later);
    const markedBefore = await marks();

    await emptyFailed({ at: later, emptied: 1 });

    expect(await dryRunAt(later)).toBe(dryRun);
    expect(dryRun).toContain(`${warning} warning failed, not stored`);
    await runAt(later);
    expect(await marks()).toEqual(markedBefore);
    expect(await isDueAt(later)).toBe(false);
  });

  it("an emptied Finance copy (#2076) doesn't hold the deletion the Owner's bells counted for", async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'), { deliver: false });
    await db
      .update(outboxMessage)
      .set({
        status: 'failed',
        lastError: 'planted',
        claimedAt: toDate({ instant: midnight('2028-01-31') }),
      })
      .where(sql`${outboxMessage.payload}->'to'->>'userId' = 'fin'`);
    await deliverAt(midnight('2028-01-31'));
    await runAt(midnight('2028-02-24'));
    const dueDay = midnight('2028-03-02');
    const dryRun = await dryRunAt(dueDay);

    await emptyFailed({ at: midnight('2028-03-02'), emptied: 1 });

    expect(await dryRunAt(dueDay)).toBe(dryRun);
    expect(await isDueAt(lastMinute('2028-03-01'))).toBe(false);
    expect(await isDueAt(dueDay)).toBe(true);
  });

  it.each([
    ['first', 'retention_first_queued_at', 'retention_first_warned_at'],
    ['last', 'retention_last_queued_at', 'retention_last_warned_at'],
  ])('the runbook SQL sends the %s warning again after its Owner bell failed for good', async (warning, queuedColumn, warnedColumn) => {
    await offSince(midnight('2027-03-01'));
    const day = warning === 'first' ? '2028-01-31' : '2028-02-24';
    if (warning === 'last') await runAt(midnight('2028-01-31'));
    await runAt(midnight(day), { deliver: false });
    await db
      .update(outboxMessage)
      .set({ status: 'failed', lastError: 'planted' })
      .where(
        sql`${outboxMessage.payload}->'to'->>'userId' = 'olga' and ${outboxMessage.status} = 'pending'`,
      );
    await deliverAt(saoPaulo(`${day} 10:00`));
    // The runbook's statement, word for word but for the two names.
    await db.execute(
      sql.raw(`UPDATE church_module
SET ${queuedColumn} = NULL
WHERE church_id = '${CHURCH}' AND module = 'scheduling'
  AND ${warnedColumn} IS NULL;`),
    );
    const again = warning === 'first' ? '2028-02-10' : '2028-02-26';
    await runAt(midnight(again));

    const kind = `module_data_deletion_${warning === 'first' ? 'soon' : 'week'}`;
    expect((await warnings()).filter((line) => line.startsWith(kind))).toEqual(
      warning === 'first'
        ? [`${kind} 2028-03-02 → fin,olga`, `${kind} 2028-03-11 → fin,olga`]
        : [`${kind} 2028-03-02 → fin,olga`, `${kind} 2028-03-04 → fin,olga`],
    );
    const row = await marks();
    expect(
      warning === 'first'
        ? row?.retentionFirstWarnedAt
        : row?.retentionLastWarnedAt,
    ).toEqual(toDate({ instant: midnight(again) }));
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
    expect(await isDueAt(lastMinute('2028-03-01'))).toBe(false);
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
    // The day the late warning named, not the period's end.
    expect(await dryRunAt(midnight('2028-03-10'))).toContain(
      'deletion day: 2028-03-17',
    );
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

  it('restore of an earlier time off, by the runbook: marks cleared, off since moved, two new warnings first', async () => {
    // The backup of 28/02 holds both warnings for 02/03. After it the Church
    // turned on on 01/03 and off again on 01/04; restored on 03/04, paused.
    await bothWarnedFor20270301();
    await setPaused(true);
    expect(await isDueAt(midnight('2028-04-03'))).toBe(true);
    // The runbook's two statements, word for word but for the names and day.
    await db.execute(
      sql.raw(`UPDATE church_module
SET retention_from = NULL, retention_deletion_on = NULL,
  retention_first_queued_at = NULL, retention_last_queued_at = NULL,
  retention_first_warned_at = NULL, retention_last_warned_at = NULL
WHERE is_on = false;`),
    );
    await db.execute(
      sql.raw(`UPDATE church_module
SET changed_at = '2028-04-01T10:00:00-03:00'
WHERE church_id = '${CHURCH}' AND module = 'scheduling'
  AND is_on = false AND changed_at < '2028-04-01T10:00:00-03:00';`),
    );
    await setPaused(false);
    await runAt(midnight('2028-04-03'));

    expect(await marks()).toMatchObject({
      isOn: false,
      changedAt: toDate({ instant: saoPaulo('2028-04-01 10:00') }),
      retentionFrom: null,
      dataDeletedAt: null,
    });
    expect(await warnings()).toEqual([soon('2028-03-02'), week('2028-03-02')]);
    await walk({ first: '2029-03-03', last: '2029-03-26', due: '2029-04-02' });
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
    await neverTurnedOn();
    await runAt(midnight('2028-01-31'));
    expect(await warnings()).toEqual([]);
    expect(await dryRunAt(midnight('2028-03-02'))).toContain(
      'No Church has a paid Module off.',
    );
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

describe('job modules.retain-off-data: under the locks', () => {
  it('the period and the pause are read together: a change between two reads never deletes', async () => {
    await bothWarnedFor20270301();
    await setMonths(12);
    await setPaused(false);
    // The operator pauses while the job waits for the Church lock...
    const lockChurch = DrizzleChurchAccessRepository.prototype.lockChurch;
    vi.spyOn(
      DrizzleChurchAccessRepository.prototype,
      'lockChurch',
    ).mockImplementation(async function (this: unknown, input) {
      await lockChurch.call(this as DrizzleChurchAccessRepository, input);
      await setPaused(true);
    });
    // ...then sets 24 months and lifts it together, right after a lone read
    // of the period under the locks. Under the locks: 12 paused, 24 running.
    const repository = DrizzleRuntimeConfigurationRepository.prototype;
    const findMonths = repository.findModuleRetentionMonths;
    vi.spyOn(repository, 'findModuleRetentionMonths').mockImplementation(
      async function (this: unknown, input) {
        const stored = await findMonths.call(
          this as DrizzleRuntimeConfigurationRepository,
          input,
        );
        if (input.tx) {
          await setMonths(24);
          await setPaused(false);
        }
        return stored;
      },
    );
    await runAt(midnight('2028-03-02'), { deliver: false });

    expect((await marks())?.dataDeletedAt).toBeNull();
  });

  /** The clock moves on while the job waits for the Church lock. */
  function lockedAt(instant: () => Instant) {
    const lockChurch = DrizzleChurchAccessRepository.prototype.lockChurch;
    vi.spyOn(
      DrizzleChurchAccessRepository.prototype,
      'lockChurch',
    ).mockImplementation(async function (this: unknown, input) {
      await lockChurch.call(this as DrizzleChurchAccessRepository, input);
      setTestClock({ instant: instant() });
    });
  }

  it('a run from the 31st at 23:59 locked on the 1st deletes nothing; locked on the 2nd, deletes dated the 2nd', async () => {
    await bothWarnedFor20270301();
    let locked = saoPaulo('2028-04-01 00:01');
    lockedAt(() => locked);
    await runAt(lastMinute('2028-03-31'), { deliver: false });
    expect((await marks())?.dataDeletedAt).toBeNull();

    locked = saoPaulo('2028-04-02 00:01');
    await runAt(lastMinute('2028-03-31'), { deliver: false });
    expect((await marks())?.dataDeletedAt).toEqual(toDate({ instant: locked }));
    const [audit] = await db
      .select({ timestamp: identityAudit.timestamp })
      .from(identityAudit)
      .where(eq(identityAudit.action, 'module_data_deleted'));
    expect(audit?.timestamp).toEqual(toDate({ instant: locked }));
  });

  it('a warning due on the 31st at 23:59 and locked on the 1st waits; locked on the 2nd, it names the day from the 2nd', async () => {
    await offSince(midnight('2027-03-01'));
    let locked = saoPaulo('2028-02-01 00:01');
    lockedAt(() => locked);
    await runAt(lastMinute('2028-01-31'), { deliver: false });
    expect(await warnings()).toEqual([]);

    locked = saoPaulo('2028-02-02 00:01');
    await runAt(lastMinute('2028-01-31'), { deliver: false });
    expect(await warnings()).toEqual([soon('2028-03-03')]);
    expect((await marks())?.retentionFirstQueuedAt).toEqual(
      toDate({ instant: locked }),
    );
  });

  it('a warning waits for its Church lock no longer than the deletion: the next Church is warned, the run fails', async () => {
    await offSince(midnight('2027-03-01'));
    await offSince(midnight('2027-03-01'), 'scheduling', OTHER_CHURCH);
    const release = await holdChurchLock(CHURCH);
    // Released well after the 5 s bound, so a run with no bound ends too.
    const timer = setTimeout(() => void release(), 9_000);
    try {
      setTestClock({ instant: midnight('2028-01-31') });
      await expect(job.run()).rejects.toThrow();
    } finally {
      clearTimeout(timer);
      await release().catch(() => undefined);
    }
    const [other] = await db
      .select()
      .from(churchModule)
      .where(eq(churchModule.churchId, OTHER_CHURCH));
    expect(other?.retentionFirstQueuedAt).toEqual(
      toDate({ instant: midnight('2028-01-31') }),
    );
    expect((await marks())?.retentionFirstQueuedAt).toBeNull();
  }, 20_000);
});

describe('the warnings (Testing 9)', () => {
  it('the runbook SQL before rolling back past 0135 clears the marks and deletes their Notifications and pending rows', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'));
    await runAt(midnight('2028-02-24'), { deliver: false });
    const left = async () => {
      const { rows } = await db.execute<{ bells: number; pending: number }>(sql`
        select
          (select count(*)::int from ${notification}
            where kind in ('module_data_deletion_soon', 'module_data_deletion_week')) as bells,
          (select count(*)::int from ${outboxMessage}
            where status in ('pending', 'processing')
              and payload->>'kind' in ('module_data_deletion_soon', 'module_data_deletion_week')) as pending`);
      return rows[0];
    };
    expect(await left()).toEqual({ bells: 2, pending: 2 });
    expect((await marks())?.retentionFirstWarnedAt).not.toBeNull();
    // The runbook's statements, word for word.
    await db.execute(
      sql.raw(`UPDATE church_module
SET retention_from = NULL, retention_deletion_on = NULL,
  retention_first_queued_at = NULL, retention_last_queued_at = NULL,
  retention_first_warned_at = NULL, retention_last_warned_at = NULL
WHERE is_on = false;`),
    );
    await db.execute(
      sql.raw(`DELETE FROM notification
WHERE kind IN ('module_data_deletion_soon', 'module_data_deletion_week');`),
    );
    await db.execute(
      sql.raw(`DELETE FROM outbox_message
WHERE status IN ('pending', 'processing')
  AND payload->>'kind' IN ('module_data_deletion_soon', 'module_data_deletion_week');`),
    );

    expect(await left()).toEqual({ bells: 0, pending: 0 });
    expect(await marks()).toMatchObject({
      isOn: false,
      retentionFrom: null,
      retentionDeletionOn: null,
      retentionFirstQueuedAt: null,
      retentionLastQueuedAt: null,
      retentionFirstWarnedAt: null,
      retentionLastWarnedAt: null,
    });
  });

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
    // Only who may open Módulos gets its button, so not Finance.
    const buttons = Object.fromEntries(
      emails.map((payload) => [
        payload.to,
        'actionUrl' in payload ? payload.actionUrl : undefined,
      ]),
    );
    expect(buttons).toEqual({
      'olga@modules.test': expect.stringMatching(
        new RegExp(`/app/modules\\?church=${CHURCH}$`),
      ),
      'fin@modules.test': null,
    });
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

  it('a bell delivered twice keeps the first counted time', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'));
    const first = (await marks())?.retentionFirstWarnedAt;
    expect(first).toEqual(toDate({ instant: midnight('2028-01-31') }));
    // The outbox hands the Owner's row over again, as after a lost lease.
    await db
      .update(outboxMessage)
      .set({ status: 'pending', channelOutcomes: null })
      .where(sql`${outboxMessage.payload}->'to'->>'userId' = 'olga'`);
    await deliverAt(saoPaulo('2028-02-03 10:00'));

    expect((await marks())?.retentionFirstWarnedAt).toEqual(first);
  });

  /** The Owner's copy of the warnings naming that day, as the outbox holds it. */
  const ownerCopyNaming = (day: string) =>
    sql`${outboxMessage.payload}->'to'->>'userId' = 'olga' and ${outboxMessage.payload}->'data'->>'deletionOn' = ${day}`;

  it('an old attempt replayed after the marks dropped does not count the new first warning', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'));
    expect((await marks())?.retentionFirstWarnedAt).not.toBeNull();
    // A longer period drops the counted marks; the new first warning is queued.
    await setMonths(13);
    await runAt(midnight('2028-03-05'), { deliver: false });
    expect(await warnings()).toEqual([soon('2028-03-02'), soon('2028-04-04')]);
    // The new bell never lands; the old one is handed over again.
    await db
      .update(outboxMessage)
      .set({ status: 'failed', lastError: 'planted' })
      .where(ownerCopyNaming('2028-04-04'));
    await db
      .update(outboxMessage)
      .set({ status: 'pending', channelOutcomes: null })
      .where(ownerCopyNaming('2028-03-02'));
    await deliverAt(saoPaulo('2028-03-05 10:00'));

    expect(await marks()).toMatchObject({
      retentionFirstQueuedAt: toDate({ instant: midnight('2028-03-05') }),
      retentionFirstWarnedAt: null,
    });
  });

  it('an old attempt requeued after the runbook SQL sent it again does not count', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'), { deliver: false });
    await db
      .update(outboxMessage)
      .set({ status: 'failed', lastError: 'planted' })
      .where(ownerCopyNaming('2028-03-02'));
    await deliverAt(saoPaulo('2028-01-31 10:00'));
    await db.execute(
      sql.raw(`UPDATE church_module
SET retention_first_queued_at = NULL
WHERE church_id = '${CHURCH}' AND module = 'scheduling'
  AND retention_first_warned_at IS NULL;`),
    );
    await runAt(midnight('2028-02-10'), { deliver: false });
    // Before the new bell lands, the dry run shows the new attempt waiting.
    expect(await dryRunAt(midnight('2028-02-10'))).toContain(
      'first warning: queued 2028-02-10T03:00:00.000Z, not counted yet',
    );
    await db
      .update(outboxMessage)
      .set({ status: 'failed', lastError: 'planted' })
      .where(ownerCopyNaming('2028-03-11'));
    await db
      .update(outboxMessage)
      .set({ status: 'pending', channelOutcomes: null, attempts: 0 })
      .where(ownerCopyNaming('2028-03-02'));
    await deliverAt(saoPaulo('2028-02-10 10:00'));

    expect(await marks()).toMatchObject({
      retentionFirstQueuedAt: toDate({ instant: midnight('2028-02-10') }),
      retentionFirstWarnedAt: null,
    });
    expect(await dryRunAt(midnight('2028-02-11'))).toContain(
      'first warning failed, not stored (queued 2028-02-10T03:00:00.000Z)',
    );
  });

  it("a Finance copy failing for good doesn't make the dry run report a failed warning", async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'), { deliver: false });
    await db
      .update(outboxMessage)
      .set({ status: 'failed', lastError: 'planted' })
      .where(sql`${outboxMessage.payload}->'to'->>'userId' = 'fin'`);
    await db
      .update(outboxMessage)
      .set({ scheduledFor: toDate({ instant: midnight('2029-01-01') }) })
      .where(sql`${outboxMessage.payload}->'to'->>'userId' = 'olga'`);

    const dryRun = await dryRunAt(midnight('2028-02-10'));
    expect(dryRun).toContain(
      'first warning: queued 2028-01-31T03:00:00.000Z, not counted yet',
    );
    expect(dryRun).not.toContain('failed');
    expect(dryRun).toContain(
      '  rows a deletion running now would take (more Events end before the real day):',
    );
  });

  it("a former Finance's copy is dropped; the Owner's arrives and counts", async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'), { deliver: false });
    await db
      .delete(accessGrant)
      .where(
        and(eq(accessGrant.userId, 'fin'), eq(accessGrant.role, 'finance')),
      );
    await deliverAt(midnight('2028-01-31'));

    expect(await bellsAndEmails()).toEqual({
      bells: ['module_data_deletion_soon → olga'],
      emails: ['olga@modules.test'],
    });
    expect((await marks())?.retentionFirstWarnedAt).not.toBeNull();
  });

  it("a former Owner's copy is dropped and doesn't count", async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'), { deliver: false });
    await transferChurchOwner({
      db,
      churchId: CHURCH,
      fromUserId: 'olga',
      toUserId: 'ada',
    });
    await deliverAt(midnight('2028-01-31'));

    expect(await bellsAndEmails()).toEqual({
      bells: ['module_data_deletion_soon → fin'],
      emails: ['fin@modules.test'],
    });
    expect((await marks())?.retentionFirstWarnedAt).toBeNull();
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

/** The retention warnings stored as bells and sent as emails, by recipient. */
async function bellsAndEmails() {
  const rows = await db
    .select({ kind: notification.kind, userId: notification.userId })
    .from(notification)
    .where(
      inArray(notification.kind, [
        'module_data_deletion_soon',
        'module_data_deletion_week',
      ]),
    );
  return {
    bells: rows.map(({ kind, userId }) => `${kind} → ${userId}`).sort(),
    emails: server.emailSender.sent
      .filter((payload) => payload.kind === 'billing.module-data-deletion')
      .map(({ to }) => to)
      .sort(),
  };
}

/** What a person's inbox says of the data's deletion, newest first. */
async function warningBellsOf(as: string) {
  const res = await server.call({
    as,
    church: CHURCH,
    method: 'GET',
    path: '/notifications',
  });
  expect(res.statusCode, res.body).toBe(200);
  const items = res.json().items as WarningBell[];
  return items.map(({ kind, data }) => ({
    kind,
    deletionOn: data.deletionOn,
    hasOverdueBill: data.hasOverdueBill,
  }));
}

interface WarningBell {
  kind: string;
  data: { deletionOn: string; hasOverdueBill: boolean };
}

/** The warning emails the Owner got, as text. */
const ownerEmails = () =>
  server.emailSender.delivered
    .filter(({ payload }) => payload.to === 'olga@modules.test')
    .map(({ request }) => request.text);

describe('a warning whose facts changed before it was delivered (#1913)', () => {
  const OVERDUE = m.notification_module_data_deletion_overdue(
    {},
    { locale: 'pt-BR' },
  );
  const NOTHING_TOLD = { bells: [], emails: [] };

  it('is not delivered and does not count once the Module is on', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'), { deliver: false });
    await turnOnAt(saoPaulo('2028-01-31 09:00'));

    const drained = await deliverAt(saoPaulo('2028-01-31 10:00'));

    expect(drained.failed).toBe(0);
    expect(await bellsAndEmails()).toEqual(NOTHING_TOLD);
    expect((await marks())?.retentionFirstWarnedAt).toBeNull();
  });

  it('is not delivered and does not count once the Module was turned on and off again', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'), { deliver: false });
    await turnOnAt(saoPaulo('2028-01-31 09:00'));
    await offSince(saoPaulo('2028-01-31 09:30'));

    await deliverAt(saoPaulo('2028-01-31 10:00'));

    expect(await bellsAndEmails()).toEqual(NOTHING_TOLD);
    expect((await marks())?.retentionFirstWarnedAt).toBeNull();
    expect(await isDueAt(midnight('2028-03-02'))).toBe(false);
  });

  it('is not retried by email once the Module is on, though its email was prepared', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'), { deliver: false });
    const busy = vi
      .spyOn(server.emailSender, 'deliver')
      .mockRejectedValue(
        new EmailSendError({ message: 'busy', retryable: true }),
      );
    expect((await deliverAt(midnight('2028-01-31'))).failed).toBe(2);
    busy.mockRestore();
    await turnOnAt(saoPaulo('2028-01-31 00:05'));

    const drained = await deliverAt(saoPaulo('2028-01-31 10:00'));

    expect(drained).toMatchObject({ claimed: 2, failed: 0 });
    expect(ownerEmails()).toEqual([]);
  });

  it('names the day Módulos shows and the job uses, and today’s overdue line', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'), { deliver: false });
    await insertDueBill({
      churchId: CHURCH,
      month: '2028-01-01',
      dueOn: '2028-01-20',
    });
    const late = saoPaulo('2028-02-03 10:00');
    await deliverAt(late);

    // 30 days from Thursday 03/02/2028 is Saturday 04/03/2028.
    const told = {
      kind: 'module_data_deletion_soon',
      deletionOn: '2028-03-04',
      hasOverdueBill: true,
    };
    expect(await warningBellsOf('olga')).toEqual([told]);
    expect(await warningBellsOf('fin')).toEqual([told]);
    const [email] = ownerEmails();
    expect(email).toContain('04/03/2028');
    expect(email).not.toContain('02/03/2028');
    expect(email).toContain(OVERDUE);
    expect(await modulesView(late)).toMatchObject({
      toldDeletionOn: '2028-03-04',
    });

    // The last one late too, with the Bill paid by then.
    await runAt(midnight('2028-02-26'), { deliver: false });
    await db.update(bill).set({ status: 'forgiven', forgivenReason: 'waived' });
    const lateAgain = saoPaulo('2028-02-29 10:00');
    await deliverAt(lateAgain);
    expect((await warningBellsOf('olga'))[0]).toEqual({
      kind: 'module_data_deletion_week',
      deletionOn: '2028-03-07',
      hasOverdueBill: false,
    });
    expect(ownerEmails()[1]).not.toContain(OVERDUE);
    expect(await modulesView(lateAgain)).toMatchObject({
      toldDeletionOn: '2028-03-07',
    });
    expect(await isDueAt(lastMinute('2028-03-06'))).toBe(false);
    expect(await isDueAt(midnight('2028-03-07'))).toBe(true);
  });

  it('names the day read by the retry, not the one its first attempt froze', async () => {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'), { deliver: false });
    // The first attempt froze its facts and then died before any channel.
    await db.update(outboxMessage).set({
      attempts: 1,
      payload: sql`${outboxMessage.payload} || jsonb_build_object('facts',
        ${outboxMessage.payload}->'data' || '{"churchName":"Frozen"}'::jsonb)`,
    });

    await deliverAt(saoPaulo('2028-02-03 10:00'));

    expect(await warningBellsOf('olga')).toMatchObject([
      { deletionOn: '2028-03-04' },
    ]);
  });

  /** First warning queued 31/01/2028 and stuck, then the period made 24 months. */
  async function madeLongerWhileStuck() {
    await offSince(midnight('2027-03-01'));
    await runAt(midnight('2028-01-31'), { deliver: false });
    await setMonths(24);
    const drained = await deliverAt(saoPaulo('2028-02-03 10:00'));
    expect(drained).toMatchObject({ claimed: 2, failed: 0 });
  }

  it('is not delivered and does not count once a longer period moved the day: both warnings start again', async () => {
    await madeLongerWhileStuck();

    expect(await bellsAndEmails()).toEqual(NOTHING_TOLD);
    expect((await marks())?.retentionFirstWarnedAt).toBeNull();
    // The next run forgets the attempt, though nothing had counted.
    await runAt(saoPaulo('2028-02-03 11:00'));
    expect(await marks()).toMatchObject({
      retentionFrom: null,
      retentionDeletionOn: null,
      retentionFirstQueuedAt: null,
    });
    await runAt(midnight('2028-02-24'));
    expect(await warnings()).toEqual([soon('2028-03-02')]);
    expect(await isDueAt(midnight('2028-03-02'))).toBe(false);

    await walk({ first: '2029-01-31', last: '2029-02-23', due: '2029-03-02' });
    expect(await modulesView(midnight('2029-01-31'))).toMatchObject({
      toldDeletionOn: '2029-03-02',
    });
  });

  it('a longer period taken back after the marks dropped: warned again, 30 days before the deletion', async () => {
    await madeLongerWhileStuck();
    await runAt(saoPaulo('2028-02-03 11:00'));
    await setMonths(12);
    await runAt(midnight('2028-02-10'));

    // 30 days from Thursday 10/02/2028 is Saturday 11/03/2028.
    expect(await warningBellsOf('olga')).toMatchObject([
      { kind: 'module_data_deletion_soon', deletionOn: '2028-03-11' },
    ]);
    expect((await marks())?.retentionFirstWarnedAt).toEqual(
      toDate({ instant: midnight('2028-02-10') }),
    );
    expect(await modulesView(midnight('2028-02-10'))).toMatchObject({
      toldDeletionOn: '2028-03-11',
    });
    await runAt(midnight('2028-03-04'));
    expect(await isDueAt(lastMinute('2028-03-10'))).toBe(false);
    expect(await isDueAt(midnight('2028-03-11'))).toBe(true);
  });
});

/** Scheduling's 15 tables, each marked retention delete. */
const SCHEDULING_TABLES = [
  'assignment',
  'assignment_audit',
  'assignment_proposal_application',
  'availability_check',
  'unavailable_shift',
  'schedule_last_told',
  'swap_request',
  'availability_ask',
  'event_group',
  'event_group_template',
  'ministry_participation',
  'ministry_scheduling_settings',
  'shift',
  'shift_requirement',
  'usual_setup',
];

/** Every row of every table, as text, but for the columns named. */
async function everyRow({ columns = [] as string[] }) {
  const tables = await db.execute<{ name: string }>(sql`
    select table_name as name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
    order by table_name`);
  const rows: Record<string, string[]> = {};
  for (const { name } of tables.rows) {
    const dropped = columns.map((column) => sql` - ${column}`);
    const result = await db.execute<{ row: string }>(
      sql`select (to_jsonb(t)${sql.join(dropped, sql``)})::text as row from ${sql.identifier(name)} t`,
    );
    rows[name] = result.rows.map(({ row }) => row).sort();
  }
  return rows;
}

/** The Church's rows in each of Scheduling's tables. */
async function schedulingCounts(churchId: string) {
  const counts: Record<string, number> = {};
  for (const table of SCHEDULING_TABLES) {
    const result = await db.execute<{ rows: number }>(
      sql`select count(*)::int as rows from ${sql.identifier(table)} where church_id = ${churchId}`,
    );
    counts[table] = result.rows[0]?.rows ?? 0;
  }
  return counts;
}

/**
 * A Church that used Volunteer Scheduling, with rows in each of its 15 tables
 * and old Scheduling Notifications, delivered, with their outbox rows.
 */
async function usedScheduling({ churchId, as, prefix }: UsedSchedulingInput) {
  setTestClock({ instant: NOW });
  const church = await buildSchedulingChurch({
    server: () => server,
    churchId,
    as,
    prefix,
  });
  const block: [string, string] = ['10:00', '11:00'];
  await church.staffedEvent({
    title: 'Culto',
    day: 8,
    bounds: block,
    blocks: [{ label: 'Turno', bounds: block, person: 'vera' }],
  });
  const open = await church.staffedEvent({
    title: 'Ensaio',
    day: 9,
    bounds: block,
    blocks: [{ label: 'Turno', bounds: block }],
  });
  await church.askAvailability(open.shiftIds);
  await church.publish();
  const [served] = [...church.labels].find(
    ([, label]) => label === 'vera in Culto Turno',
  ) ?? [''];
  await church.ask({
    as: church.key('vera'),
    method: 'POST',
    path: `/volunteer/assignments/${served}/swap-requests`,
    payload: { note: 'Vou viajar nesse dia.' },
  });
  // Written by Assign's API; the builder above writes the Assignment alone.
  await db.insert(assignmentAudit).values({
    churchId,
    assignmentId: served,
    actorId: as,
    action: 'created',
  });
  await db.insert(assignmentProposalApplication).values({
    churchId,
    applicationKey: randomUUID(),
    cycleId: church.cycleId,
    ministryId: church.ministryId,
    reviewToken: 'review',
    additions: [],
  });
  await deliverAt(NOW);
  const counts = await schedulingCounts(churchId);
  for (const table of SCHEDULING_TABLES) {
    expect(counts[table], table).toBeGreaterThan(0);
  }
  const notices = await db
    .select({ kind: notification.kind })
    .from(notification)
    .where(eq(notification.churchId, churchId));
  expect(notices.length).toBeGreaterThan(0);
}

/** Both Churches used Scheduling; the first one's Owner is Olga, the other's Bea. */
async function bothUsedScheduling() {
  await usedScheduling({ churchId: CHURCH, as: 'olga', prefix: '' });
  await usedScheduling({ churchId: OTHER_CHURCH, as: 'bea', prefix: 'b-' });
}

/** Each table's count in the dry run's block for that Church. */
function dryRunCounts({ dryRun, slug }: DryRunCountsInput) {
  const block = dryRun
    .split('\n\n')
    .find((part) => part.includes(`Church ${slug} `));
  const counts: Record<string, number> = {};
  for (const [, table, rows] of block?.matchAll(/^ {4}(\w+): (\d+)$/gm) ?? []) {
    if (table && rows) counts[table] = Number(rows);
  }
  return counts;
}

interface UsedSchedulingInput {
  churchId: string;
  as: string;
  prefix: string;
}

interface DryRunCountsInput {
  dryRun: string;
  slug: string;
}

/** The tables holding a person, emptied by a deletion (spec #1555, decision 6). */
const PERSON_TABLES = [
  'assignment',
  'assignment_audit',
  'assignment_proposal_application',
  'availability_check',
  'unavailable_shift',
  'schedule_last_told',
  'swap_request',
];

describe('the deletion once, and the dry run', () => {
  // Changed on purpose by #1820: until then this proof read "a due Church
  // keeps every row through a run". Now the due Church is deleted on its day,
  // and the proof is that it happens once: the next day's run changes no row.
  it('Proof 1: a due Church is deleted on its day, and a second run the next day changes no row', async () => {
    await bothUsedScheduling();
    await bothWarnedFor20270301();
    expect(await isDueAt(midnight('2028-03-02'))).toBe(true);
    const otherBefore = await schedulingCounts(OTHER_CHURCH);

    await runAt(midnight('2028-03-02'));

    const counts = await schedulingCounts(CHURCH);
    for (const table of PERSON_TABLES) expect(counts[table], table).toBe(0);
    expect(await schedulingCounts(OTHER_CHURCH)).toEqual(otherBefore);
    expect(logged).toContain(
      `[ModuleRetention] deleted scheduling for church ${CHURCH} off since 2027-03-01`,
    );
    expect(await dryRunAt(midnight('2028-03-03'))).toContain(
      'skipped: already-deleted',
    );
    // From 03/03 the job has nothing to send: outbox and inbox compare too.
    const before = await everyRow({});

    await runAt(midnight('2028-03-03'));

    expect(await everyRow({})).toEqual(before);
  });

  it('Proof 2: the dry run on a due, a paused, a blocked and a failed-warning Church changes no row', async () => {
    await bothUsedScheduling();
    await setMonths(12);
    // Due: the first Church, both warnings counted.
    await bothWarnedFor20270301();
    // Failed: the other Church's Owner bell failed for good.
    await offSince(midnight('2027-03-01'), 'scheduling', OTHER_CHURCH);
    await runAt(midnight('2028-02-02'), { deliver: false });
    await db
      .update(outboxMessage)
      .set({ status: 'failed', lastError: 'planted' })
      .where(
        and(
          sql`${outboxMessage.payload}->'to'->>'userId' = 'bea'`,
          sql`${outboxMessage.payload}->>'kind' = 'module_data_deletion_soon'`,
        ),
      );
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
    // The whole line: the operator reads it before a real deletion (#1820).
    expect(due.split('\n')).toContain('  would delete');
    expect(due).toContain(
      'first warning failed, not stored (queued 2028-02-02T03:00:00.000Z)',
    );
    expect(due).toContain('skipped: no-retention-share');
    expect(due).toContain('skipped: already-deleted');
    for (const [churchId, slug] of [
      [CHURCH, 'modules-a'],
      [OTHER_CHURCH, 'modules-b'],
    ] as const) {
      const counts = dryRunCounts({ dryRun: due, slug });
      const real = await schedulingCounts(churchId);
      // Every Event has ended: each table goes whole, but the parts are reset.
      for (const table of SCHEDULING_TABLES) {
        const taken =
          counts[table] ??
          counts[`${table}_deleted`] ??
          counts[`${table}_reset`];
        expect(taken, `${slug} ${table}`).toBe(real[table]);
      }
    }
    expect(paused).toContain('Paused: yes');
    expect(paused.split('\n')).toContain('  paused; held: would delete');
    // Names no person: no user's name or email.
    expect(`${due}\n${paused}`).not.toMatch(
      /\b(b-)?(olga|fin|ada|abe|pat|bea|vera|caio|bento|nina)\b|@/,
    );
    if (!DRY_RUN_OUTPUT) return;
    await writeFile(
      DRY_RUN_OUTPUT,
      `# operator retention-status, at ${at}\n\n## not paused\n${due}\n\n## paused\n${paused}\n`,
    );
  });
});
