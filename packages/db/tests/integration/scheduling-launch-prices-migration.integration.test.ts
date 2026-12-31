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
const MIGRATION_TAG = '0120_scheduling_launch_prices';
const scratchName = `scheduling_launch_prices_migration_${process.pid}`;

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

  // A migrations copy whose journal stops before the launch prices.
  folder = mkdtempSync(join(tmpdir(), 'scheduling-launch-prices-migration-'));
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

const ANNOUNCED_AT = '2026-01-01T00:00:00.000Z';

async function priceRows() {
  const { rows } = await scratch.query(
    `SELECT module, member_range AS "memberRange", price_reais AS "priceReais",
       effective_from AS "effectiveFrom", announced_at AS "announcedAt"
     FROM price_table ORDER BY module, member_range, effective_from`,
  );
  return rows;
}

const prices = (rows: Awaited<ReturnType<typeof priceRows>>) =>
  rows.map(({ module, memberRange, priceReais }) => ({
    module,
    memberRange,
    priceReais,
  }));

// The cases run in order: an empty table first, then the same one again.
describe(`migration ${MIGRATION_TAG}`, () => {
  it("writes Volunteer Scheduling's six launch prices, effective at once", async () => {
    const before = Date.now();

    await applyMigration();

    const rows = await priceRows();
    expect(prices(rows)).toEqual(
      [50, 99, 139, 188, 267, 376].map((priceReais, index) => ({
        module: 'scheduling',
        memberRange: index + 1,
        priceReais,
      })),
    );
    for (const { effectiveFrom, announcedAt } of rows) {
      expect(effectiveFrom.getTime()).toBeGreaterThanOrEqual(before - 1000);
      expect(effectiveFrom.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
      expect(announcedAt).toEqual(effectiveFrom);
    }
  });

  it('leaves existing rows alone, and running it again changes nothing', async () => {
    await scratch.query(
      `INSERT INTO price_table (module, member_range, price_reais, effective_from, announced_at)
       VALUES ('kids', 1, 30, $1, $1)`,
      [ANNOUNCED_AT],
    );
    const first = await priceRows();

    await applyMigration();

    expect(await priceRows()).toEqual(first);
    expect(first).toHaveLength(7);
  });

  it('writes only the Ranges Volunteer Scheduling has no price for', async () => {
    await scratch.query(
      `DELETE FROM price_table WHERE module = 'scheduling' AND member_range <> 2`,
    );
    await scratch.query(
      `UPDATE price_table SET price_reais = 120 WHERE module = 'scheduling'`,
    );

    await applyMigration();

    const scheduling = prices(await priceRows()).filter(
      ({ module }) => module === 'scheduling',
    );
    expect(scheduling.map(({ priceReais }) => priceReais)).toEqual([
      50, 120, 139, 188, 267, 376,
    ]);
  });
});
