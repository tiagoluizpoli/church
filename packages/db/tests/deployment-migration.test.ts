import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  DeploymentMigrationFailure,
  runDeploymentMigrations,
} from '@/deployment-migration';
import { dropDatabase } from '@/drop-databases';
import { getIntegrationDatabaseUrl } from '@/integration-database-url';

const PACKAGE = join(import.meta.dirname, '..');
const MIGRATIONS = join(PACKAGE, 'src/migrations');
const NOTHING_APPLIED_EXIT = 3;
const BREAKPOINT = '\n--> statement-breakpoint\n';
const scratchName = `church_deployment_migration_${process.pid}`;

const adminUrl = new URL(getIntegrationDatabaseUrl());
adminUrl.pathname = '/postgres';
const scratchUrl = new URL(adminUrl);
scratchUrl.pathname = `/${scratchName}`;
const databaseUrl = scratchUrl.toString();

let admin: pg.Client;
let folder: string;

async function query<Row extends pg.QueryResultRow>(
  text: string,
): Promise<Row[]> {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    return (await client.query<Row>(text)).rows;
  } finally {
    await client.end();
  }
}

const ledger = () =>
  query('SELECT * FROM drizzle.__drizzle_migrations ORDER BY id');

async function exists(table: string): Promise<boolean> {
  const [row] = await query<{ present: boolean }>(
    `SELECT to_regclass('public.${table}') IS NOT NULL AS present`,
  );
  return row?.present === true;
}

/** A migrations folder of its own: each migration is its list of statements. */
function writeMigrations(migrations: Record<string, string[]>): void {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(join(folder, 'meta'), { recursive: true });
  const entries = Object.entries(migrations).map(([tag, sql], idx) => {
    writeFileSync(join(folder, `${tag}.sql`), sql.join(BREAKPOINT));
    return { idx, tag, when: idx + 1, version: '7', breakpoints: true };
  });
  writeFileSync(
    join(folder, 'meta/_journal.json'),
    JSON.stringify({ entries }),
  );
}

async function failure(url = databaseUrl): Promise<DeploymentMigrationFailure> {
  const outcome = await runDeploymentMigrations({
    databaseUrl: url,
    migrationsFolder: folder,
  }).catch((error: unknown) => error);
  expect(outcome).toBeInstanceOf(DeploymentMigrationFailure);
  return outcome as DeploymentMigrationFailure;
}

function run(command: string[], url = databaseUrl) {
  const result = spawnSync('bun', ['run', ...command], {
    cwd: PACKAGE,
    env: { ...process.env, DATABASE_URL: url },
    encoding: 'utf8',
  });
  return { code: result.status, output: `${result.stdout}${result.stderr}` };
}

const migrateDeployment = (url?: string) => run(['db:migrate:deployment'], url);
const drizzleKitMigrate = () => run(['drizzle-kit', 'migrate']);

describe('deployment migrations', () => {
  beforeAll(async () => {
    folder = mkdtempSync(join(tmpdir(), 'deployment-migration-'));
    admin = new pg.Client({ connectionString: adminUrl.toString() });
    await admin.connect();
  });

  beforeEach(async () => {
    await dropDatabase({ admin, database: scratchName });
    await admin.query(`CREATE DATABASE ${scratchName}`);
  });

  afterAll(async () => {
    await dropDatabase({ admin, database: scratchName });
    await admin.end();
    rmSync(folder, { recursive: true, force: true });
  });

  it('names the failed migration and its PostgreSQL error, and applies nothing', async () => {
    writeMigrations({
      '0000_first': ['CREATE TABLE first (id int PRIMARY KEY)'],
      '0001_second': [
        'CREATE TABLE second (id int)',
        'INSERT INTO first VALUES (41); INSERT INTO first VALUES (41)',
      ],
      '0002_third': ['CREATE TABLE third (id int)'],
    });

    const { message, nothingApplied } = await failure();

    // The row data PostgreSQL adds as detail, "Key (id)=(41)…", stays out.
    expect(message).toBe(
      'Migration 0001_second failed: duplicate key value violates unique constraint "first_pkey" (SQLSTATE 23505)',
    );
    expect(nothingApplied).toBe(true);
    expect(await exists('first')).toBe(false);
    expect(await ledger()).toEqual([]);
  });

  it('counts only the pending migrations when it names the failed one', async () => {
    writeMigrations({ '0000_first': ['CREATE TABLE first (id int)'] });
    await runDeploymentMigrations({ databaseUrl, migrationsFolder: folder });
    const before = await ledger();
    writeMigrations({
      '0000_first': ['CREATE TABLE first (id int)'],
      '0001_second': ['CREATE TABLE second (id int)'],
      '0002_third': ['SELECT missing FROM first'],
    });

    const { message, nothingApplied } = await failure();

    expect(message).toContain('Migration 0002_third failed:');
    expect(nothingApplied).toBe(true);
    expect(await exists('second')).toBe(false);
    expect(await ledger()).toEqual(before);
  });

  it('is certain about a check that fails only at the commit', async () => {
    writeMigrations({
      '0000_first': [
        'CREATE TABLE first (id int PRIMARY KEY, other int REFERENCES first DEFERRABLE INITIALLY DEFERRED)',
        'INSERT INTO first VALUES (1, 2)',
      ],
    });

    const { message, nothingApplied } = await failure();

    expect(message).toContain('Committing the migrations failed:');
    expect(nothingApplied).toBe(true);
    expect(await exists('first')).toBe(false);
  });

  it('is not certain once the connection is lost during the migrations', async () => {
    writeMigrations({
      '0000_first': ['SELECT pg_terminate_backend(pg_backend_pid())'],
    });

    expect((await failure()).nothingApplied).toBe(false);
  });

  // Certainty rests on it: a COMMIT of its own would keep half a deployment.
  it('has no migration that ends the transaction itself', () => {
    const control =
      /^\s*(commit|rollback|abort|begin|start\s+transaction)(\s+(work|transaction))?\s*;/im;
    const offenders = readdirSync(MIGRATIONS)
      .filter((file) => file.endsWith('.sql'))
      .filter((file) =>
        control.test(readFileSync(join(MIGRATIONS, file), 'utf8')),
      );
    expect(offenders).toEqual([]);
  });

  describe('db:migrate:deployment', () => {
    it('exits with the code that says nothing was applied', async () => {
      // 0135 creates this table; every migration before it runs first.
      await query('CREATE TABLE debt_reminder (id int)');

      const { code, output } = migrateDeployment();

      expect(output).toMatch(
        /Migration 01\d\d_\S+ failed: relation "debt_reminder" already exists \(SQLSTATE 42P07\)/,
      );
      expect(code).toBe(NOTHING_APPLIED_EXIT);
      expect(output).not.toContain(scratchUrl.password);
      expect(await ledger()).toEqual([]);
      expect(await exists('church')).toBe(false);
    });

    it('exits with the same code, and no address, when it cannot connect', () => {
      const unreachable = new URL(databaseUrl);
      unreachable.hostname = '127.0.0.1';
      unreachable.port = '1';

      const { code, output } = migrateDeployment(unreachable.toString());

      expect(output).toContain('ECONNREFUSED');
      expect(output).not.toContain('127.0.0.1');
      expect(code).toBe(NOTHING_APPLIED_EXIT);
    });

    it('finds nothing pending after drizzle-kit migrate, and drizzle-kit nothing after it', async () => {
      const first = drizzleKitMigrate();
      expect(first.code, first.output).toBe(0);
      const byDrizzleKit = await ledger();

      const second = migrateDeployment();
      expect(second.code, second.output).toBe(0);
      expect(second.output).toContain('No migration is pending.');
      expect(await ledger()).toEqual(byDrizzleKit);

      await dropDatabase({ admin, database: scratchName });
      await admin.query(`CREATE DATABASE ${scratchName}`);
      const third = migrateDeployment();
      expect(third.code, third.output).toBe(0);
      const byDeployment = await ledger();
      expect(byDeployment).toEqual(byDrizzleKit);

      const fourth = drizzleKitMigrate();
      expect(fourth.code, fourth.output).toBe(0);
      expect(await ledger()).toEqual(byDeployment);
    });
  });
}, 180_000);
