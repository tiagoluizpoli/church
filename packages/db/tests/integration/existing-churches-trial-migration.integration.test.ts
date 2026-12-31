import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dropDatabase } from '@/drop-databases';
import { getIntegrationDatabaseUrl } from '@/integration-database-url';

const MIGRATIONS = join(import.meta.dirname, '../../src/migrations');
const MIGRATION_TAG = '0122_existing_churches_trial';
const scratchName = `existing_churches_trial_migration_${process.pid}`;

let admin: pg.Client;
let scratch: pg.Client;
let folder: string;

function scratchUrls() {
  const url = new URL(getIntegrationDatabaseUrl());
  const scratchUrl = new URL(url);
  url.pathname = '/postgres';
  scratchUrl.pathname = `/${scratchName}`;
  return { admin: url.toString(), scratch: scratchUrl.toString() };
}

async function applyMigration() {
  for (const statement of readFileSync(
    join(MIGRATIONS, `${MIGRATION_TAG}.sql`),
    'utf8',
  ).split('--> statement-breakpoint')) {
    await scratch.query(statement);
  }
}

beforeAll(async () => {
  const urls = scratchUrls();
  admin = new pg.Client({ connectionString: urls.admin });
  await admin.connect();
  await dropDatabase({ admin, database: scratchName });
  await admin.query(`CREATE DATABASE ${scratchName}`);
  scratch = new pg.Client({ connectionString: urls.scratch });
  await scratch.connect();

  // A migrations copy whose journal stops before the Trials.
  folder = mkdtempSync(join(tmpdir(), 'existing-churches-trial-migration-'));
  cpSync(MIGRATIONS, folder, { recursive: true });
  const journalPath = join(folder, 'meta/_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'));
  const index = journal.entries.findIndex(
    (entry: { tag: string }) => entry.tag === MIGRATION_TAG,
  );
  if (index < 0) throw new Error(`Missing migration: ${MIGRATION_TAG}`);
  journal.entries = journal.entries.slice(0, index);
  writeFileSync(journalPath, JSON.stringify(journal));
  await migrate(drizzle(scratch), { migrationsFolder: folder });
});

afterAll(async () => {
  await scratch?.end();
  if (admin) await dropDatabase({ admin, database: scratchName });
  await admin?.end();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

const ON_SAO_PAULO = '0a000000-0000-4000-8000-000000000001';
const ON_KIRITIMATI = '0a000000-0000-4000-8000-000000000002';
const ON_PAGO_PAGO = '0a000000-0000-4000-8000-000000000003';
const OFF = '0a000000-0000-4000-8000-000000000004';
const WITHOUT_ROW = '0a000000-0000-4000-8000-000000000005';
const ALREADY_IN_TRIAL = '0a000000-0000-4000-8000-000000000006';
const EARLIER_START = '2026-01-01T12:00:00.000Z';

async function insertChurch(id: string, timezone: string) {
  await scratch.query(
    'INSERT INTO organization (id, name, slug, created_at) VALUES ($1, $2, $3, now())',
    [id, 'Church', id],
  );
  await scratch.query('INSERT INTO church (id, timezone) VALUES ($1, $2)', [
    id,
    timezone,
  ]);
}

async function insertScheduling(churchId: string, isOn: boolean) {
  await scratch.query(
    `INSERT INTO church_module (church_id, module, is_on, changed_at)
     VALUES ($1, 'scheduling', $2, now())`,
    [churchId, isOn],
  );
}

async function trialRows() {
  const { rows } = await scratch.query(
    `SELECT church_id AS "churchId", module, started_at AS "startedAt",
       last_day::text AS "lastDay", chargeable_from::text AS "chargeableFrom",
       notice_days_sent AS "noticeDaysSent"
     FROM module_trial ORDER BY church_id, module`,
  );
  return rows;
}

/** The Modules on with no Trial row: none may be. */
async function onWithoutTrial() {
  const { rows } = await scratch.query(
    `SELECT church_module.church_id FROM church_module
     LEFT JOIN module_trial USING (church_id, module)
     WHERE church_module.is_on AND module_trial.church_id IS NULL`,
  );
  return rows;
}

/** The day `instant` falls on in `timeZone`, `days` later, as YYYY-MM-DD. */
function dayIn(instant: Date, timeZone: string, days: number) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone }).format(instant);
  const shifted = new Date(`${day}T00:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

// The cases run in order: the empty database first, then the same one with Churches.
describe(`migration ${MIGRATION_TAG}`, () => {
  it('passes on an empty database and writes nothing', async () => {
    await applyMigration();
    expect(await trialRows()).toEqual([]);
  });

  it("gives every Church with Scheduling on a Trial from the migration's time, in its time zone", async () => {
    await insertChurch(ON_SAO_PAULO, 'America/Sao_Paulo');
    await insertChurch(ON_KIRITIMATI, 'Pacific/Kiritimati');
    await insertChurch(ON_PAGO_PAGO, 'Pacific/Pago_Pago');
    await insertChurch(OFF, 'UTC');
    await insertChurch(WITHOUT_ROW, 'UTC');
    await insertChurch(ALREADY_IN_TRIAL, 'UTC');
    for (const id of [ON_SAO_PAULO, ON_KIRITIMATI, ON_PAGO_PAGO]) {
      await insertScheduling(id, true);
    }
    await insertScheduling(OFF, false);
    await insertScheduling(ALREADY_IN_TRIAL, true);
    await scratch.query(
      `INSERT INTO module_trial (church_id, module, started_at, last_day, chargeable_from, notice_days_sent)
       VALUES ($1, 'scheduling', $2, '2026-01-30', '2026-01-31', '{7}')`,
      [ALREADY_IN_TRIAL, EARLIER_START],
    );
    const before = Date.now();

    await applyMigration();

    const rows = await trialRows();
    expect(rows.map(({ churchId }) => churchId)).toEqual([
      ON_SAO_PAULO,
      ON_KIRITIMATI,
      ON_PAGO_PAGO,
      ALREADY_IN_TRIAL,
    ]);
    const [started] = rows;
    expect(started.startedAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(started.startedAt.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    for (const [index, timeZone] of [
      'America/Sao_Paulo',
      'Pacific/Kiritimati',
      'Pacific/Pago_Pago',
    ].entries()) {
      expect(rows[index]).toEqual({
        churchId: rows[index].churchId,
        module: 'scheduling',
        startedAt: started.startedAt,
        lastDay: dayIn(started.startedAt, timeZone, 29),
        chargeableFrom: dayIn(started.startedAt, timeZone, 30),
        noticeDaysSent: [],
      });
    }
    expect(rows[3]).toEqual({
      churchId: ALREADY_IN_TRIAL,
      module: 'scheduling',
      startedAt: new Date(EARLIER_START),
      lastDay: '2026-01-30',
      chargeableFrom: '2026-01-31',
      noticeDaysSent: [7],
    });
    expect(await onWithoutTrial()).toEqual([]);
  });

  it('leaves existing rows alone, and running it again changes nothing', async () => {
    const first = await trialRows();

    await applyMigration();

    expect(await trialRows()).toEqual(first);
  });
});
