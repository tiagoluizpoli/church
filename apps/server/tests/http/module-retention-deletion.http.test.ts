// biome-ignore-all lint/style/useNamingConvention: rows compare as the database writes them, snake_case
import { appConfig } from '@church/app-config';
import { accessGrant, churchModule, runtimeConfiguration } from '@church/db';
import {
  addMilliseconds,
  type Instant,
  parseInstant,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import {
  type TimedWorkErrorReport,
  TimedWorkRunner,
} from '@lunalabs/timed-work';
import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { PERSON_DATA_DECLARATIONS } from '@/main/di/person-data';
import type { RetainOffModuleDataJob } from '@/modules/core/application/retain-off-module-data-job';
import type { PersonDataDeclaration } from '@/modules/core/domain/person-data/person-data-declaration';
import { DrizzleTimedJobRepository } from '@/modules/core/infrastructure/repositories/drizzle-timed-job.repository';
import { retentionStatus } from '@/scripts/retention-status';
import { buildChurchMembership } from '@/seeds/builders/church';
import { readCatalog } from '@/tests/integration/person-data-check';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  type AccountDeletionApp,
  requestDeletion,
  seedAccount,
  signIn,
  startAccountDeletionApp,
} from '@/tests/test-support/account-deletion-app';
import { saoPaulo } from '@/tests/test-support/bills';
import { DAY_MS, moduleCalls } from '@/tests/test-support/church-modules';
import { courtesyCommands, operator } from '@/tests/test-support/courtesy';
import { insertDueBill } from '@/tests/test-support/overdue-bills';
import { buildLaunchPrices } from '@/tests/test-support/price-table';
import {
  DELETION_AT,
  FIRST_WARNED_AT,
  type FilledChurch,
  LAST_WARNED_AT,
  OFF_SINCE,
  plantFilledChurch,
} from '@/tests/test-support/retention-filled-church';
import { buildRetentionJob } from '@/tests/test-support/retention-job';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

/**
 * #1820's tests 2 (the cases left from ticket 1), 3 (what the deletion
 * removes), 4 (nothing changes for anyone else) and 8 (a failure), and ticket
 * 1's restore runbook checked against the real deletion. The Church is part
 * B of the step-1 table posted on #1820; what becomes of each row is written
 * out below from that table, never worked out by a query.
 */

const FILLED = '9a111111-1111-4111-8111-111111111111';
const FILLED_ON = '9a222222-2222-4222-8222-222222222222';
const LOCKED = '9a333333-3333-4333-8333-333333333333';
const REQUESTED = '9a444444-4444-4444-8444-444444444444';
const AUTOMATIC = '9a555555-5555-4555-8555-555555555555';
const NEVER = '9a666666-6666-4666-8666-666666666666';
const DELETED = '9a777777-7777-4777-8777-777777777777';
const SECOND_DUE = '9a888888-8888-4888-8888-888888888888';

let server: UserHeaderApp;
let job: RetainOffModuleDataJob;
const logged: string[] = [];
/** C1 (off, due at T) and C2 (on, the same data); V3 moved from C1 to C2. */
let filled: FilledChurch;
let filledOn: FilledChurch;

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
  // Set, at the default: an unset one is reported on every run.
  await db
    .insert(runtimeConfiguration)
    .values({ code: 'module_retention_months', value: sql`'12'::jsonb` });
  setTestClock({ instant: parseInstant({ value: '2027-01-04T12:00:00Z' }) });
  await buildLaunchPrices();
  filledOn = await plantFilledChurch({
    churchId: FILLED_ON,
    slug: 'ret-b',
    isOff: false,
  });
  filled = await plantFilledChurch({
    churchId: FILLED,
    holdsSharedProfile: true,
    slug: 'ret-a',
    isOff: true,
    transferTo: filledOn,
  });
  logged.length = 0;
  job = buildRetentionJob({ logged });
});

afterEach(() => {
  resetClock();
});

async function setPaused(paused: boolean) {
  const value = sql`${JSON.stringify(paused)}::jsonb`;
  await db
    .insert(runtimeConfiguration)
    .values({ code: 'module_retention_paused', value })
    .onConflictDoUpdate({ target: runtimeConfiguration.code, set: { value } });
}

async function runAt(instant: Instant) {
  setTestClock({ instant });
  await job.run();
}

/** An instant as `to_jsonb` writes a timestamptz column on this connection. */
async function jsonTime(instant: Instant): Promise<string> {
  const { rows } = await db.execute<{ value: string }>(
    sql`select to_jsonb(${toDate({ instant })}::timestamptz) #>> '{}' as value`,
  );
  return rows[0]?.value ?? '';
}

type Row = Record<string, unknown>;

/** Each of the Church's Scheduling tables, with the column that names a row. */
const SCHEDULING_TABLES = {
  swap_request: 'id',
  assignment_audit: 'id',
  assignment_proposal_application: 'application_key',
  schedule_last_told: 'volunteer_id',
  unavailable_shift: 'id',
  availability_check: 'id',
  availability_ask: 'id',
  assignment: 'id',
  shift_requirement: 'id',
  shift: 'id',
  ministry_participation: 'id',
  usual_setup: 'id',
  event_group_template: 'id',
  event_group: 'id',
  ministry_scheduling_settings: 'ministry_id',
  notification: 'id',
  outbox_message: 'id',
} as const;

type SchedulingTable = keyof typeof SCHEDULING_TABLES;

/** The Church's rows of one table, whole, by their part B code. */
async function rowsOf(
  church: FilledChurch,
  table: SchedulingTable,
): Promise<Record<string, Row>> {
  const key = SCHEDULING_TABLES[table];
  const { rows } = await db.execute<{ key: string; row: Row }>(sql`
    select ${sql.identifier(key)}::text as key, to_jsonb(t) as row
    from ${sql.identifier(table)} t
    where church_id = ${church.churchId}
    order by 1`);
  return Object.fromEntries(
    rows.map(({ key: rowId, row }) => [church.codeOf(rowId) ?? rowId, row]),
  );
}

async function allRowsOf(church: FilledChurch) {
  const all: Partial<Record<SchedulingTable, Record<string, Row>>> = {};
  for (const table of Object.keys(SCHEDULING_TABLES) as SchedulingTable[]) {
    all[table] = await rowsOf(church, table);
  }
  return all;
}

/** The Church's `church_module` row for Scheduling, whole. */
async function moduleRowsOf(churchId: string): Promise<Row[]> {
  const { rows } = await db.execute<{ row: Row }>(sql`
    select to_jsonb(t) as row from church_module t
    where church_id = ${churchId} and module = 'scheduling'`);
  return rows.map(({ row }) => row);
}

/** Every row of every table that has a `church_id`, for one Church, as text. */
async function everyRowOfChurch(churchId: string) {
  const catalog = await readCatalog({ db });
  const rows: Record<string, string[]> = {};
  for (const table of catalog.tables) {
    const hasChurch = catalog.columns.some(
      (column) => column.table === table && column.column === 'church_id',
    );
    if (!hasChurch) continue;
    const result = await db.execute<{ row: string }>(sql`
      select to_jsonb(t)::text as row from ${sql.identifier(table)} t
      where church_id = ${churchId} order by 1`);
    rows[table] = result.rows.map(({ row }) => row);
  }
  return rows;
}

/** A row stays exactly as it was. */
const UNCHANGED = 'unchanged';
type Outcome = typeof UNCHANGED | Row;

/**
 * Part B.2: the rows of C1 left after the run, by code, and how each reads.
 * A table not listed here, or a code not listed under it, is emptied.
 */
function expectedAfter(
  t: string,
): Partial<Record<SchedulingTable, Record<string, Outcome>>> {
  const shell = { state: 'preparing', touched_at: null, updated_at: t };
  const newPart = {
    default_direction: 'all_out',
    event_group_catch_all_name: null,
    stop_requested_at: null,
    prep_minutes: 0,
    wrap_up_minutes: 0,
  };
  return {
    shift: {
      S3: UNCHANGED,
      S4: UNCHANGED,
      S6: UNCHANGED,
      S9: UNCHANGED,
      S11: UNCHANGED,
    },
    ministry_participation: {
      P3: shell,
      P4: shell,
      P6: shell,
      P8: shell,
      // Already at the first stage and untouched: only updated_at moves.
      P9: { updated_at: t },
      P10: shell,
      P11: shell,
    },
    ministry_scheduling_settings: {
      M1: newPart,
      M2: { stop_requested_at: null },
      M3: { prep_minutes: 0 },
      M4: { ministry_id: filled.id('M4'), church_id: FILLED, ...newPart },
    },
    notification: {
      N4: UNCHANGED,
      N5: UNCHANGED,
      N6: UNCHANGED,
      N7: UNCHANGED,
    },
    outbox_message: {
      O6: UNCHANGED,
      O7: UNCHANGED,
      O8: UNCHANGED,
      O9: UNCHANGED,
      O10: UNCHANGED,
    },
  };
}

const range = (prefix: string, last: number) =>
  Array.from({ length: last }, (_, index) => `${prefix}${index + 1}`);

/** Part B.1: the codes of C1's rows in each table before the run. */
const PART_B_CODES: Record<SchedulingTable, string[]> = {
  swap_request: ['SW1', 'SW2'],
  assignment_audit: ['AA1', 'AA2'],
  assignment_proposal_application: ['APA1'],
  // Keyed by its volunteer: L1 is V1's.
  schedule_last_told: ['V1'],
  unavailable_shift: ['UN1'],
  availability_check: ['AC1', 'AC2'],
  availability_ask: ['Q1', 'Q3'],
  assignment: range('A', 6),
  shift_requirement: ['SR1', 'SR3', 'SR4', 'SR7', 'SR8', 'SR11'],
  shift: range('S', 11),
  ministry_participation: range('P', 11),
  usual_setup: ['US1'],
  event_group_template: ['GT1'],
  event_group: ['G1'],
  // Keyed by its Ministry: M4 has none.
  ministry_scheduling_settings: ['M1', 'M2', 'M3'],
  notification: range('N', 7),
  outbox_message: range('O', 10),
};

/** Part B's record: the rows each step removed, added or reset. */
const RECORDED_ROWS = {
  swap_request: 2,
  assignment_audit: 2,
  assignment_proposal_application: 1,
  schedule_last_told: 1,
  unavailable_shift: 1,
  availability_check: 2,
  availability_ask: 2,
  assignment: 6,
  shift_requirement: 6,
  shift: 6,
  ministry_participation_deleted: 4,
  ministry_participation_reset: 7,
  usual_setup: 1,
  event_group_template: 1,
  event_group: 1,
  ministry_scheduling_settings_reset: 3,
  ministry_scheduling_settings_added: 1,
  outbox_message: 5,
  notification: 3,
};

/** Where a search of every column finds the Church's people, as `table.column`. */
async function whereFound(church: FilledChurch): Promise<string[]> {
  const catalog = await readCatalog({ db });
  const markers = [...church.markers.keys()];
  const found = new Set<string>();
  for (const { table, column } of catalog.columns) {
    const { rows } = await db.execute<{ hits: number }>(sql`
      select count(*)::int as hits from ${sql.identifier(table)}
      where ${sql.identifier(column)}::text ilike any (${sql`array[${sql.join(
        markers.map((marker) => sql`${`%${marker}%`}`),
        sql`, `,
      )}]::text[]`})`);
    if ((rows[0]?.hits ?? 0) > 0) found.add(`${table}.${column}`);
  }
  return [...found].sort();
}

/**
 * Decision 11, written out: every column where C1's own people stay after the
 * deletion (Core, Billing, and Notifications and outbox rows of other kinds).
 * V1's User is shared with C2 and is not searched for; her profile V1 is.
 */
const KEPT_PERSON_COLUMNS = [
  // The Users themselves, and their Church Memberships and access.
  'user.id',
  'user.name',
  'user.email',
  'member.user_id',
  'access_grant.user_id',
  // Volunteer profiles (V3's retired one too) and Ministry Memberships.
  'volunteer.id',
  'volunteer.user_id',
  'ministry_membership.id',
  'ministry_membership.volunteer_id',
  'ministry_membership_role.ministry_membership_id',
  // V3's transfer out, and the invitation it took.
  'volunteer_transfer.user_id',
  'volunteer_transfer.source_volunteer_id',
  'ministry_invitation.invitee_user_id',
  // Core's log: IA1 names its actor, subject and the ended membership.
  'identity_audit.actor_id',
  'identity_audit.subject_id',
  'identity_audit.details',
  // N4 to N7 and O6 to O10, of the kinds that stay.
  'notification.user_id',
  // Only for the kept kinds: N4 (ministry_added) names its membership. The
  // check below proves every Notification left is of a kept kind.
  'notification.data',
  'outbox_message.payload',
];

const isSchedulingColumn = (found: string) =>
  Object.keys(SCHEDULING_TABLES)
    .filter((table) => table !== 'notification' && table !== 'outbox_message')
    .some((table) => found.startsWith(`${table}.`));

describe('test 3: what the deletion removes (spec #1555, R1 and R2)', () => {
  it('leaves part B.2 row by row, and the record names every step', async () => {
    const before = await allRowsOf(filled);
    const [moduleBefore] = await moduleRowsOf(FILLED);
    const t = await jsonTime(DELETION_AT);
    // Every row the expectations name was planted, and nothing else.
    for (const table of Object.keys(SCHEDULING_TABLES) as SchedulingTable[]) {
      expect(Object.keys(before[table] ?? {}).toSorted(), table).toEqual(
        PART_B_CODES[table].toSorted(),
      );
    }

    await runAt(DELETION_AT);

    const after = await allRowsOf(filled);
    const expected = expectedAfter(t);
    for (const table of Object.keys(SCHEDULING_TABLES) as SchedulingTable[]) {
      const outcomes = expected[table] ?? {};
      const rows = before[table] ?? {};
      const kept = Object.fromEntries(
        Object.entries(outcomes).map(([code, outcome]) => [
          code,
          outcome === UNCHANGED ? rows[code] : { ...rows[code], ...outcome },
        ]),
      );
      expect(after[table], table).toEqual(kept);
    }
    // Every kept participation moved: its updated_at is T.
    for (const row of Object.values(after.ministry_participation ?? {})) {
      expect(row.updated_at).toBe(t);
    }
    expect(await moduleRowsOf(FILLED)).toEqual([
      { ...moduleBefore, data_deleted_at: t },
    ]);
    const { rows: records } = await db.execute<{ row: Row }>(sql`
      select to_jsonb(t) as row from identity_audit t
      where action = 'module_data_deleted'`);
    expect(records.map(({ row }) => row)).toEqual([
      {
        id: expect.any(String),
        church_id: FILLED,
        ministry_invitation_id: null,
        actor_id: null,
        actor_name: null,
        action: 'module_data_deleted',
        subject_id: null,
        subject_name: null,
        details: {
          module: 'scheduling',
          changedAt: '2027-03-01T12:00:00.000Z',
          firstWarnedAt: FIRST_WARNED_AT,
          lastWarnedAt: LAST_WARNED_AT,
          rows: RECORDED_ROWS,
        },
        reason: null,
        correlation_id: expect.any(String),
        timestamp: t,
      },
    ]);
    expect(logged).toContain(
      `[ModuleRetention] deleted scheduling for church ${FILLED} off since 2027-03-01`,
    );
  });

  it("finds the Church's people only in the tables decision 11 keeps", async () => {
    // The search works: before the run it finds them in Scheduling's tables.
    expect((await whereFound(filled)).filter(isSchedulingColumn)).not.toEqual(
      [],
    );

    await runAt(DELETION_AT);

    const found = await whereFound(filled);
    expect(found.filter(isSchedulingColumn)).toEqual([]);
    expect(found).toEqual(KEPT_PERSON_COLUMNS.toSorted());
    // What stays in the inbox and outbox is of the kinds that stay.
    const { rows } = await db.execute<{ kind: string }>(sql`
      select kind from notification where church_id = ${FILLED}
      union select coalesce(payload->>'kind', kind::text) from outbox_message
      where church_id = ${FILLED} order by 1`);
    expect(rows.map(({ kind }) => kind)).toEqual([
      'billing.transactional',
      'invitation.chained',
      'ministry_added',
      'ministry_invitation',
      'module_data_deletion_soon',
      'module_data_deletion_week',
    ]);
  });
});

/** The rows the dry run says a deletion running now would take, by step. */
async function dryRunRows(slug: string) {
  const dryRun = (await retentionStatus({ db, at: DELETION_AT })).join('\n');
  const block = dryRun
    .split('\n\n')
    .find((part) => part.includes(`Church ${slug} `));
  const steps = [...(block ?? '').matchAll(/^ {4}(\w+): (\d+)$/gm)];
  return Object.fromEntries(
    steps.map(([, step, rows]) => [step, Number(rows)]),
  );
}

describe('the dry run beside the deletion (#1936)', () => {
  it('counts what the deletion then removes and resets, step by step, and keeps the warning times after it', async () => {
    const counted = await dryRunRows('ret-a');

    await runAt(DELETION_AT);

    const { rows } = await db.execute<{ rows: Record<string, number> }>(sql`
      select details->'rows' as rows from identity_audit
      where action = 'module_data_deleted' and church_id = ${FILLED}`);
    // The one step not counted: those parts are written, not taken.
    const { ministry_scheduling_settings_added: added, ...taken } =
      rows[0]?.rows ?? {};
    expect(added).toBe(1);
    expect(counted).toEqual(taken);
    for (const [step, count] of Object.entries(counted)) {
      expect(count, step).toBeGreaterThan(0);
    }
    const after = await retentionStatus({ db, at: DELETION_AT });
    expect(after).toEqual(
      expect.arrayContaining([
        '  skipped: already-deleted',
        `  first warning: counted ${FIRST_WARNED_AT} (queued ${FIRST_WARNED_AT})`,
        `  last warning: counted ${LAST_WARNED_AT} (queued ${LAST_WARNED_AT})`,
      ]),
    );
  });
});

interface UnemptiedTablesInput {
  declarations: readonly PersonDataDeclaration[];
  before: Record<string, string[]>;
  after: Record<string, string[]>;
}

/** Tables marked `delete` that keep rows on purpose: test 3 reads each one's rows. */
const KEEPS_SHELLS = new Set([
  'shift',
  'ministry_participation',
  'ministry_scheduling_settings',
]);

/** Each table marked `delete` that the filled Church has no row of, or that the deletion left rows of. */
function unemptiedTables({
  declarations,
  before,
  after,
}: UnemptiedTablesInput): string[] {
  return declarations
    .flatMap(({ tables }) => tables)
    .filter(({ retention }) => retention === 'delete')
    .flatMap(({ table }) => {
      if (!before[table]?.length) return [`${table}: no row planted`];
      const isLeft = !KEEPS_SHELLS.has(table) && after[table]?.length !== 0;
      return isLeft ? [`${table}: rows left`] : [];
    });
}

describe('every table marked delete, by the declarations (#1936)', () => {
  it('is emptied, and a marked table the deletion forgets is found', async () => {
    const before = await everyRowOfChurch(FILLED);
    await runAt(DELETION_AT);
    const after = await everyRowOfChurch(FILLED);

    expect(
      unemptiedTables({
        declarations: PERSON_DATA_DECLARATIONS,
        before,
        after,
      }),
    ).toEqual([]);
    // Event stands for a table a new Module marks and its share forgets.
    const forgotten: PersonDataDeclaration = {
      module: 'made-up',
      tables: [
        { table: 'event', mark: 'stays', retention: 'delete' },
        { table: 'made_up', mark: 'stays', retention: 'delete' },
      ],
    };
    expect(
      unemptiedTables({
        declarations: [...PERSON_DATA_DECLARATIONS, forgotten],
        before,
        after,
      }),
    ).toEqual(['event: rows left', 'made_up: no row planted']);
  });
});

/** The other Churches of test 4, each planted with part B's rows. */
async function plantOthers() {
  const others: FilledChurch[] = [];
  for (const [churchId, slug] of [
    [LOCKED, 'ret-c'],
    [REQUESTED, 'ret-d'],
    [AUTOMATIC, 'ret-e'],
    [NEVER, 'ret-f'],
    [DELETED, 'ret-g'],
  ] as const) {
    others.push(await plantFilledChurch({ churchId, slug, isOff: false }));
  }
  await setState(LOCKED, 'locked');
  await setState(REQUESTED, 'requested');
  await setState(AUTOMATIC, 'automatic');
  await db.delete(churchModule).where(eq(churchModule.churchId, NEVER));
  await db
    .update(churchModule)
    .set({
      ...dueMarks(),
      isOn: false,
      dataDeletedAt: toDate({ instant: saoPaulo('2028-03-02 00:00') }),
    })
    .where(eq(churchModule.churchId, DELETED));
  return others;
}

/** For C1 and C2: a Courtesy, its Operator Action and a waived Bill (spec #1554). */
async function plantBillingRecords() {
  await operator('setup-identity', '--environment', 'staging');
  for (const [churchId, slug] of [
    [FILLED, 'ret-a'],
    [FILLED_ON, 'ret-b'],
  ] as const) {
    await courtesyCommands(slug).grant();
    await insertDueBill({
      churchId,
      month: '2027-01-01',
      dueOn: '2027-01-10',
      status: 'forgiven',
    });
  }
}

/** C1's retention marks: with the Module off, the rule would say "delete" at T. */
function dueMarks() {
  return {
    changedAt: toDate({ instant: OFF_SINCE }),
    retentionFrom: toDate({ instant: OFF_SINCE }),
    retentionDeletionOn: '2028-03-02',
    retentionFirstQueuedAt: toDate({ instant: FIRST_WARNED_AT }),
    retentionLastQueuedAt: toDate({ instant: LAST_WARNED_AT }),
    retentionFirstWarnedAt: toDate({ instant: FIRST_WARNED_AT }),
    retentionLastWarnedAt: toDate({ instant: LAST_WARNED_AT }),
  };
}

type WaitingState = 'locked' | 'requested' | 'automatic';

/** On, with C1's marks, and locked (#1805) or waiting to turn off (#1809). */
async function setState(churchId: string, state: WaitingState) {
  const asked = toDate({ instant: saoPaulo('2028-02-28 10:00') });
  const applies = toDate({ instant: saoPaulo('2028-03-31 00:00') });
  const states = {
    locked: { lockedSince: asked },
    requested: {
      offKind: 'requested' as const,
      offRequestedAt: asked,
      offAppliesNotBefore: applies,
    },
    automatic: {
      offKind: 'automatic' as const,
      offRequestedAt: asked,
      offAppliesNotBefore: applies,
      offLatestAt: applies,
    },
  };
  await db
    .update(churchModule)
    .set({ ...dueMarks(), isOn: true, ...states[state] })
    .where(
      and(
        eq(churchModule.churchId, churchId),
        eq(churchModule.module, 'scheduling'),
      ),
    );
}

/** The tables C1's deletion empties or changes, which test 3 compares. */
const C1_TABLES = new Set([...Object.keys(SCHEDULING_TABLES), 'church_module']);

/**
 * Every row of every table, as text, but C1's rows of the tables test 3
 * compares, and the deletion's own audit row.
 */
async function everyRowButTheDeletion() {
  const catalog = await readCatalog({ db });
  const rows: Record<string, string[]> = {};
  for (const table of catalog.tables) {
    const where = C1_TABLES.has(table)
      ? sql`where church_id is distinct from ${FILLED}`
      : table === 'identity_audit'
        ? sql`where action <> 'module_data_deleted'`
        : sql``;
    const result = await db.execute<{ row: string }>(sql`
      select to_jsonb(t)::text as row from ${sql.identifier(table)} t
      ${where} order by 1`);
    rows[table] = result.rows.map(({ row }) => row);
  }
  return rows;
}

describe('test 4: nothing changes for anyone else', () => {
  it('every row of every table compares equal, but the deleted Church’s Scheduling data, record and mark', async () => {
    await plantOthers();
    await plantBillingRecords();
    const before = await everyRowButTheDeletion();
    // No statement of the deletion names these, and no foreign key reaches them.
    expect(before.courtesy_period).toHaveLength(2);
    expect(before.operator_action).toHaveLength(2);
    expect(before.bill?.filter((row) => row.includes('"waived"'))).toHaveLength(
      2,
    );
    const others = await Promise.all(
      [FILLED_ON, LOCKED, REQUESTED, AUTOMATIC, NEVER, DELETED].map(
        everyRowOfChurch,
      ),
    );

    await runAt(DELETION_AT);

    expect(await everyRowButTheDeletion()).toEqual(before);
    expect(
      await Promise.all(
        [FILLED_ON, LOCKED, REQUESTED, AUTOMATIC, NEVER, DELETED].map(
          everyRowOfChurch,
        ),
      ),
    ).toEqual(others);
    // The deletion did happen, once, and only for C1.
    const { rows } = await db.execute<{ churchId: string }>(sql`
      select church_id as "churchId" from identity_audit
      where action = 'module_data_deleted' order by 1`);
    expect(rows).toEqual([{ churchId: FILLED }]);
    // Every Ministry row is Core's and stays: no part's save touched one.
    expect(before.ministry?.length).toBe(4 * 7);
  });
});

describe('test 2: the cases left from ticket 1', () => {
  it.each([
    ['locked (#1805)', 'locked'],
    ['waiting to turn off, requested (#1809)', 'requested'],
    ['waiting to turn off, automatic (#1809)', 'automatic'],
  ] as const)('%s, with everything else due: no warning, nothing deleted', async (_, state) => {
    await setState(FILLED, state);
    const before = await everyRowOfChurch(FILLED);

    await runAt(DELETION_AT);
    await runAt(
      addMilliseconds({ instant: DELETION_AT, milliseconds: DAY_MS }),
    );

    expect(await everyRowOfChurch(FILLED)).toEqual(before);
    expect(logged).toEqual([]);
  });
});

/** Fails step 8 (the Assignments) for one Church, as a test-only trigger. */
async function plantFailureAtStep8(churchId: string) {
  // churchId is one of this file's constants, never input.
  await db.execute(
    sql.raw(`
    create function retention_planted_failure() returns trigger
    language plpgsql as $$
    begin
      if old.church_id = '${churchId}' then
        raise exception 'planted failure at step 8';
      end if;
      return old;
    end $$;
    create trigger retention_planted_failure before delete on assignment
    for each row execute function retention_planted_failure();`),
  );
}

async function removePlantedFailure() {
  await db.execute(
    sql.raw(`
    drop trigger if exists retention_planted_failure on assignment;
    drop function if exists retention_planted_failure();`),
  );
}

describe('test 8: a failure', () => {
  afterEach(removePlantedFailure);

  it('rolls the Church back whole, deletes the next one, retries, and reports after 5 failures', async () => {
    const second = await plantFilledChurch({
      churchId: SECOND_DUE,
      slug: 'ret-h',
      isOff: true,
    });
    const reports: TimedWorkErrorReport[] = [];
    const errors: string[] = [];
    const runner = new TimedWorkRunner({
      jobs: [job],
      repository: new DrizzleTimedJobRepository({ db }),
      runLimitMs: appConfig.timedWork.runLimitMs,
      backoffCapMinutes: appConfig.timedWork.backoffCapMinutes,
      reportAfterFailures: appConfig.timedWork.reportAfterFailures,
      errorReporter: { report: (report) => reports.push(report) },
    });
    const logError = (line: string) => errors.push(line);
    const before = await everyRowOfChurch(FILLED);
    await plantFailureAtStep8(FILLED);

    setTestClock({ instant: DELETION_AT });
    await runner.runDue({ logError });

    expect(await everyRowOfChurch(FILLED)).toEqual(before);
    expect(await rowsOf(second, 'assignment')).toEqual({});
    expect(
      logged.filter((line) => line.startsWith('[ModuleRetention] deleted')),
    ).toEqual([
      `[ModuleRetention] deleted scheduling for church ${SECOND_DUE} off since 2027-03-01`,
    ]);
    expect(reports).toEqual([]);

    // Timed work tries it again on later runs; the fifth failure is reported once.
    for (let day = 1; day <= 5; day += 1) {
      setTestClock({
        instant: addMilliseconds({
          instant: DELETION_AT,
          milliseconds: day * DAY_MS,
        }),
      });
      await runner.runDue({ logError });
    }
    expect(reports).toHaveLength(1);
    expect(reports[0]?.tags).toMatchObject({
      timed_job: 'modules.retain-off-data',
    });
    expect(await everyRowOfChurch(FILLED)).toEqual(before);

    await removePlantedFailure();
    setTestClock({
      instant: addMilliseconds({
        instant: DELETION_AT,
        milliseconds: 7 * DAY_MS,
      }),
    });
    await runner.runDue({ logError });
    expect(await rowsOf(filled, 'assignment')).toEqual({});
    expect(
      logged.filter((line) => line.startsWith('[ModuleRetention] deleted')),
    ).toHaveLength(2);
  });
});

describe("ticket 1's restore runbook, against the real deletion", () => {
  // Warned, turned on Wed 01/03/2028; the backup of Mon 28/02/2028, restored
  // on Sun 05/03/2028, still has the Module off with both warnings counted.
  const restoredOn = saoPaulo('2028-03-05 08:00');

  it('pause first: nothing is deleted while paused, nor once the Owner turned it on and the pause is lifted', async () => {
    await setPaused(true);
    const before = await everyRowOfChurch(FILLED);
    await runAt(restoredOn);
    expect(await everyRowOfChurch(FILLED)).toEqual(before);

    setTestClock({ instant: saoPaulo('2028-03-05 09:00') });
    const turned = await moduleCalls(() => server).turn({
      as: filled.user('own'),
      church: FILLED,
      isOn: true,
    });
    expect(turned.statusCode, turned.body).toBe(200);
    await setPaused(false);
    await runAt(saoPaulo('2028-03-05 10:00'));

    expect(await rowsOf(filled, 'assignment')).not.toEqual({});
    expect(
      logged.filter((line) => line.startsWith('[ModuleRetention] deleted')),
    ).toEqual([]);
  });

  it('without the pause, the first run deletes', async () => {
    await runAt(restoredOn);

    expect(await rowsOf(filled, 'assignment')).toEqual({});
    expect(logged).toContain(
      `[ModuleRetention] deleted scheduling for church ${FILLED} off since 2027-03-01`,
    );
  });
});

describe('test 2: counted, then the Owner deletes the account', () => {
  let accounts: AccountDeletionApp;
  const oona = {
    id: 'ret-oona',
    name: 'Oona Dona',
    email: 'oona@retention.test',
  };

  beforeAll(async () => {
    accounts = await startAccountDeletionApp();
  });

  afterAll(async () => {
    await accounts.app.close();
  });

  // Part B's planted messages may fail to deliver: what counts is the marks.
  const deliverAt = async (instant: Instant) => {
    setTestClock({ instant });
    await accounts.root.outboxDrainer.drainOnce({ limit: 50 });
  };

  it('with the real account deletion: still counted, deleted Thu 02/03/2028', async () => {
    // Off since 01/03/2027, nothing counted yet; Oona is the Owner.
    await db
      .update(churchModule)
      .set({
        retentionFrom: null,
        retentionDeletionOn: null,
        retentionFirstQueuedAt: null,
        retentionLastQueuedAt: null,
        retentionFirstWarnedAt: null,
        retentionLastWarnedAt: null,
      })
      .where(eq(churchModule.churchId, FILLED));
    await seedAccount(oona);
    await buildChurchMembership({
      db,
      churchId: FILLED,
      userId: oona.id,
      accessLevel: 'member',
    });
    const ownerGrant = (userId: string) =>
      and(
        eq(accessGrant.churchId, FILLED),
        eq(accessGrant.userId, userId),
        eq(accessGrant.role, 'owner'),
      );
    await db.delete(accessGrant).where(ownerGrant(filled.user('own')));
    await db
      .insert(accessGrant)
      .values({ churchId: FILLED, userId: oona.id, role: 'owner' });

    await runAt(saoPaulo('2028-01-31 00:00'));
    await deliverAt(saoPaulo('2028-01-31 00:00'));
    // The Church passes back to its first Owner; Oona deletes her account.
    setTestClock({ instant: saoPaulo('2028-02-01 10:00') });
    await db.delete(accessGrant).where(ownerGrant(oona.id));
    await db
      .insert(accessGrant)
      .values({ churchId: FILLED, userId: filled.user('own'), role: 'owner' });
    const cookie = await signIn({ app: accounts.app, email: oona.email });
    const deleted = await requestDeletion({ app: accounts.app, cookie });
    expect(deleted.statusCode, deleted.body).toBe(200);
    expect(deleted.json()).toEqual({ kind: 'deleted' });

    await runAt(saoPaulo('2028-02-24 00:00'));
    await deliverAt(saoPaulo('2028-02-24 00:00'));
    const [counted] = await db
      .select()
      .from(churchModule)
      .where(eq(churchModule.churchId, FILLED));
    expect(counted?.retentionFirstWarnedAt).toEqual(
      toDate({ instant: saoPaulo('2028-01-31 00:00') }),
    );
    expect(counted?.retentionLastWarnedAt).toEqual(
      toDate({ instant: saoPaulo('2028-02-24 00:00') }),
    );
    await runAt(saoPaulo('2028-03-01 23:59'));
    expect(await rowsOf(filled, 'assignment')).not.toEqual({});

    await runAt(saoPaulo('2028-03-02 00:00'));

    expect(await rowsOf(filled, 'assignment')).toEqual({});
    const [gone] = await db
      .select()
      .from(churchModule)
      .where(eq(churchModule.churchId, FILLED));
    expect(gone?.dataDeletedAt).toEqual(
      toDate({ instant: saoPaulo('2028-03-02 00:00') }),
    );
  });
});
