import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectedDatabaseName } from '@/database-target-resolver';
import { getIntegrationDatabaseUrl } from '@/integration-database-url';
import {
  declaredScopedWorktree,
  SHARED_SERVICE_VARIABLES,
} from '@/machine-scope';

const RESET_SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'src',
  'scripts',
  'reset-db.ts',
);
/** CHURCH_WORKTREE is an unscoped identity: the command adds the machine
 * prefix in shared mode (ADR-0018). A three-letter purpose keeps
 * `church_<46-character identity>__<purpose>_dev` within PostgreSQL's 63
 * bytes in local mode. */
const SCRATCH_WORKTREE = `${process.env.CHURCH_WORKTREE ?? 'unspecified'}__rdc`;
/** The worktree the command reports: SCRATCH_WORKTREE as scoped. */
const SCOPED_SCRATCH_WORKTREE = declaredScopedWorktree({
  worktree: SCRATCH_WORKTREE,
});
const SCRATCH_DATABASE = expectedDatabaseName({
  purpose: 'development',
  worktree: SCOPED_SCRATCH_WORKTREE,
});
/** The command runs in this machine's mode, as `db:reset:dev` would. */
const SHARED_SERVICE_ENV = Object.fromEntries(
  SHARED_SERVICE_VARIABLES.map((variable) => [variable, process.env[variable]]),
);
const SENTINEL_TABLE = 'reset_dev_sentinel';

interface RunResetInput {
  databaseUrl: string;
  worktree: string;
}

interface RunResetResult {
  status: number | null;
  output: string;
}

interface DatabaseUrlForInput {
  database: string;
}

const integrationDatabaseUrl = getIntegrationDatabaseUrl();

function databaseUrlFor(input: DatabaseUrlForInput): string {
  const url = new URL(integrationDatabaseUrl);
  url.pathname = `/${input.database}`;
  url.search = '';
  return url.toString();
}

interface CredentialsOfInput {
  databaseUrl: string;
}

function credentialsOf(input: CredentialsOfInput): string {
  const url = new URL(input.databaseUrl);
  return `${url.username}:${url.password}`;
}

function runReset(input: RunResetInput): RunResetResult {
  const result = spawnSync('bun', [RESET_SCRIPT], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      ...SHARED_SERVICE_ENV,
      CHURCH_EXEC_PURPOSE: 'development',
      CHURCH_WORKTREE: input.worktree,
      DATABASE_URL: input.databaseUrl,
    },
  });

  return { status: result.status, output: result.stdout + result.stderr };
}

const adminPool = new pg.Pool({
  connectionString: databaseUrlFor({ database: 'postgres' }),
  max: 1,
});

describe('db:reset:dev command', () => {
  beforeAll(async () => {
    await adminPool.query(
      `drop database if exists "${SCRATCH_DATABASE}" with (force)`,
    );
    await adminPool.query(`create database "${SCRATCH_DATABASE}"`);

    const stalePool = new pg.Pool({
      connectionString: databaseUrlFor({ database: SCRATCH_DATABASE }),
      max: 1,
    });
    stalePool.on('error', () => {});
    await stalePool.query('select 1');
    await adminPool.query(
      `drop database if exists "${SCRATCH_DATABASE}" with (force)`,
    );
    await stalePool.end();
    await adminPool.query(`create database "${SCRATCH_DATABASE}"`);
  });

  afterAll(async () => {
    await adminPool.query(
      `drop database if exists "${SCRATCH_DATABASE}" with (force)`,
    );
    await adminPool.end();
  });

  it("resets only the current worktree's development database after a redacted preflight", async () => {
    const scratchUrl = databaseUrlFor({ database: SCRATCH_DATABASE });
    const scratchPool = new pg.Pool({ connectionString: scratchUrl, max: 1 });
    await scratchPool.query(`create table ${SENTINEL_TABLE} (id int)`);

    const result = runReset({
      databaseUrl: scratchUrl,
      worktree: SCRATCH_WORKTREE,
    });

    const sentinel = await scratchPool.query(
      'select 1 from pg_tables where tablename = $1',
      [SENTINEL_TABLE],
    );
    // pool.end() resolves before its client's socket closes, so a later
    // force-drop can still kill that client (57P01).
    scratchPool.on('error', () => {});
    await scratchPool.end();

    expect(result.status).toBe(0);
    expect(result.output).toContain(
      `purpose=development worktree=${SCOPED_SCRATCH_WORKTREE}`,
    );
    expect(result.output).toContain(`database=${SCRATCH_DATABASE}`);
    expect(result.output).not.toContain(
      credentialsOf({ databaseUrl: scratchUrl }),
    );
    expect(sentinel.rowCount).toBe(0);
  });

  it("refuses another purpose's database before touching it", () => {
    const result = runReset({
      databaseUrl: integrationDatabaseUrl,
      worktree: SCRATCH_WORKTREE,
    });

    expect(result.status).toBe(1);
    expect(result.output).toContain('Development database reset failed');
    expect(result.output).not.toContain('purpose=development');
    expect(result.output).not.toContain(
      credentialsOf({ databaseUrl: integrationDatabaseUrl }),
    );
  });
});
