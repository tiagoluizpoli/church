import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DeleteBucketCommand,
  GetBucketPolicyCommand,
  HeadBucketCommand,
} from '@aws-sdk/client-s3';
import { expectedDatabaseName } from '@church/db/database-target-resolver';
import { dropDatabase } from '@church/db/drop-databases';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { declaredScopedWorktree } from '@church/db/machine-scope';
import { scratchDatabaseName } from '@church/db/scratch-database-name';
import { env } from '@church/env/server';
import { s3Bucket, s3Client } from '@lunalabs/file-storage';
import { fromDate, today } from '@lunalabs/time';
import { verifyPassword } from 'better-auth/crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SEED_PERSONA_PASSWORD } from '@/seeds/blueprints/credentials';
import { DEVELOPMENT_CHURCH_TIMEZONE } from '@/seeds/blueprints/development';

const SERVER_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RESEED_COMMAND = join(
  SERVER_ROOT,
  'seeds',
  'development',
  'reseed-dev.ts',
);
/** CHURCH_WORKTREE is an unscoped identity: the command adds the machine
 * prefix in shared mode (ADR-0018). Three-letter purposes keep
 * `church_<46-character identity>__<purpose>_dev` within PostgreSQL's 63
 * bytes in local mode. */
const IDENTITY = process.env.CHURCH_WORKTREE ?? 'unspecified';
const SCRATCH_WORKTREE = `${IDENTITY}__rsd`;
const ABSENT_WORKTREE = `${IDENTITY}__abs`;
/** The worktree the command reports: SCRATCH_WORKTREE as scoped. */
const SCOPED_SCRATCH_WORKTREE = declaredScopedWorktree({
  worktree: SCRATCH_WORKTREE,
});
const SCRATCH_DATABASE = expectedDatabaseName({
  purpose: 'development',
  worktree: SCOPED_SCRATCH_WORKTREE,
});
const SCRATCH_E2E_DATABASE = expectedDatabaseName({
  purpose: 'e2e',
  worktree: SCOPED_SCRATCH_WORKTREE,
});
const OTHER_WORKTREE_DATABASE = scratchDatabaseName({
  purpose: 'other',
  kind: 'dev',
});
const ABSENT_DATABASE = expectedDatabaseName({
  purpose: 'development',
  worktree: declaredScopedWorktree({ worktree: ABSENT_WORKTREE }),
});
const SENTINEL_TABLE = 'reseed_dev_sentinel';
const PHASE_LINES = [
  '[1/5] reset: ok',
  '[2/5] migrate: ok',
  '[3/5] load: ok',
  '[4/5] verify: ok',
  '[5/5] upcoming: ok',
];
/** Stamped from the clock at load time, so they differ between reseeds. */
const TIME_DERIVED_OR_AUDIT_COLUMNS = new Set([
  'created_at',
  'updated_at',
  'expires_at',
  'joined_at',
  'changed_at',
  // operator_action: when provisioning ran.
  'at',
]);

/**
 * The Price Table and the Terms versions are written by their migrations, not
 * the seed: each rebuild gives their rows a new id and the migration's own
 * time. Their prices and versions still compare.
 */
const MIGRATION_STAMPED_COLUMNS = new Set([
  'id',
  'effective_from',
  'announced_at',
]);

const MIGRATION_STAMPED_TABLES = ['price_table', 'terms_version'];

const integrationDatabaseUrl = getIntegrationDatabaseUrl();

interface DatabaseUrlForInput {
  database: string;
  host?: string;
}

function databaseUrlFor({ database, host }: DatabaseUrlForInput): string {
  const url = new URL(integrationDatabaseUrl);
  url.pathname = `/${database}`;
  url.search = '';
  if (host) url.hostname = host;
  return url.toString();
}

const credentials = (() => {
  const url = new URL(integrationDatabaseUrl);
  return `${url.username}:${url.password}`;
})();

interface RunReseedInput {
  databaseUrl: string;
  args?: string[];
  nodeEnv?: string;
  worktree?: string;
  bucket?: string;
}

interface RunReseedResult {
  status: number | null;
  output: string;
}

function runReseed({
  databaseUrl,
  args = [],
  nodeEnv = 'development',
  worktree = SCRATCH_WORKTREE,
  bucket,
}: RunReseedInput): RunReseedResult {
  const result = spawnSync('bun', [RESEED_COMMAND, ...args], {
    cwd: SERVER_ROOT,
    encoding: 'utf8',
    env: {
      ...process.env,
      CHURCH_EXEC_PURPOSE: 'development',
      CHURCH_WORKTREE: worktree,
      DATABASE_URL: databaseUrl,
      NODE_ENV: nodeEnv,
      ...(bucket ? { S3_BUCKET: bucket } : {}),
    },
  });

  return { status: result.status, output: result.stdout + result.stderr };
}

const adminPool = new pg.Pool({
  connectionString: databaseUrlFor({ database: 'postgres' }),
  max: 1,
});

interface DatabaseInput {
  database: string;
}

async function recreateDatabase({ database }: DatabaseInput): Promise<void> {
  await dropDatabase({ admin: adminPool, database });
  await adminPool.query(`create database "${database}"`);
}

interface WithDatabaseInput<T> extends DatabaseInput {
  use: (pool: pg.Pool) => Promise<T>;
}

async function withDatabase<T>({
  database,
  use,
}: WithDatabaseInput<T>): Promise<T> {
  const pool = new pg.Pool({
    connectionString: databaseUrlFor({ database }),
    max: 1,
  });
  try {
    return await use(pool);
  } finally {
    // pool.end() resolves before its client's socket closes, so a later force-drop can still kill that client (57P01).
    pool.on('error', () => {});
    await pool.end();
  }
}

async function plantSentinel({ database }: DatabaseInput): Promise<void> {
  await withDatabase({
    database,
    use: (pool) =>
      pool.query(`create table if not exists ${SENTINEL_TABLE} (id int)`),
  });
}

interface HasTableInput extends DatabaseInput {
  table: string;
}

async function hasTable({ database, table }: HasTableInput): Promise<boolean> {
  return await withDatabase({
    database,
    use: async (pool) => {
      const result = await pool.query(
        'select 1 from pg_tables where schemaname = $1 and tablename = $2',
        ['public', table],
      );
      return result.rowCount === 1;
    },
  });
}

interface PublicTableRow {
  tablename: string;
}

type GraphSnapshot = Record<string, string[]>;

interface VerifiesPasswordInput {
  hash: string;
}

/**
 * Every row of every application table, minus the columns the clock stamps.
 * The salted credential hash differs per hash by design, so it is compared by
 * whether it still verifies the development password — once per distinct
 * hash, since every persona shares one and hashing is deliberately slow.
 */
async function snapshotGraph({
  database,
}: DatabaseInput): Promise<GraphSnapshot> {
  return await withDatabase({
    database,
    use: async (pool) => {
      const tables = await pool.query<PublicTableRow>(
        "select tablename from pg_tables where schemaname = 'public' order by tablename",
      );
      const snapshot: GraphSnapshot = {};
      const verifiedByHash = new Map<string, boolean>();
      const verifiesPassword = async ({
        hash,
      }: VerifiesPasswordInput): Promise<boolean> => {
        const known = verifiedByHash.get(hash);
        if (known !== undefined) return known;
        const verified = await verifyPassword({
          hash,
          password: SEED_PERSONA_PASSWORD,
        });
        verifiedByHash.set(hash, verified);
        return verified;
      };

      for (const { tablename } of tables.rows) {
        const rows = await pool.query<Record<string, unknown>>(
          `select * from "${tablename}"`,
        );
        if (rows.rowCount === 0) continue;

        const normalized: string[] = [];
        for (const row of rows.rows) {
          const kept: Record<string, unknown> = {};
          for (const [column, value] of Object.entries(row)) {
            if (TIME_DERIVED_OR_AUDIT_COLUMNS.has(column)) continue;
            if (
              MIGRATION_STAMPED_TABLES.includes(tablename) &&
              MIGRATION_STAMPED_COLUMNS.has(column)
            ) {
              continue;
            }
            kept[column] =
              tablename === 'account' && column === 'password'
                ? await verifiesPassword({ hash: String(value) })
                : value;
          }
          normalized.push(JSON.stringify(kept));
        }
        snapshot[tablename] = normalized.sort();
      }

      return snapshot;
    },
  });
}

function currentChurchDay(): string {
  return today({
    instant: fromDate({ date: new Date() }),
    timeZone: DEVELOPMENT_CHURCH_TIMEZONE,
  });
}

describe('db:reseed:dev command', () => {
  beforeAll(async () => {
    for (const database of [
      SCRATCH_DATABASE,
      SCRATCH_E2E_DATABASE,
      OTHER_WORKTREE_DATABASE,
    ]) {
      await recreateDatabase({ database });
      await plantSentinel({ database });
    }
  });

  afterAll(async () => {
    for (const database of [
      SCRATCH_DATABASE,
      SCRATCH_E2E_DATABASE,
      OTHER_WORKTREE_DATABASE,
    ]) {
      await dropDatabase({ admin: adminPool, database });
    }
    await adminPool.end();
  });

  // Own budget: two full reseeds measured 14.7-29s across concurrent gates; one hit the default 30s.
  it('rebuilds the worktree development database after a redacted preflight, the same way twice', async () => {
    const databaseUrl = databaseUrlFor({ database: SCRATCH_DATABASE });

    const first = runReseed({ databaseUrl, args: ['--anchor=2026-03-15'] });
    expect(first.status, first.output).toBe(0);
    const firstGraph = await snapshotGraph({ database: SCRATCH_DATABASE });

    const second = runReseed({ databaseUrl, args: ['--anchor=2026-03-15'] });
    expect(second.status, second.output).toBe(0);
    const secondGraph = await snapshotGraph({ database: SCRATCH_DATABASE });

    expect(first.output).toContain(
      `purpose=development worktree=${SCOPED_SCRATCH_WORKTREE}`,
    );
    expect(first.output).toContain(`database=${SCRATCH_DATABASE}`);
    expect(first.output).not.toContain(credentials);
    expect(first.output).toContain(
      `anchor=2026-03-15 timeZone=${DEVELOPMENT_CHURCH_TIMEZONE}`,
    );
    const phaseOrder = PHASE_LINES.map((line) => first.output.indexOf(line));
    expect(phaseOrder.every((index) => index >= 0)).toBe(true);
    expect(phaseOrder).toEqual([...phaseOrder].sort((a, b) => a - b));
    expect(first.output.indexOf('purpose=development')).toBeLessThan(
      phaseOrder[0] ?? -1,
    );
    expect(first.output).toContain('db:reseed:dev complete');
    expect(first.output).not.toContain('Redemption path');

    expect(
      await hasTable({ database: SCRATCH_DATABASE, table: SENTINEL_TABLE }),
    ).toBe(false);
    expect(Object.keys(firstGraph)).toEqual(
      expect.arrayContaining(['organization', 'user', 'account', 'volunteer']),
    );
    expect(secondGraph).toEqual(firstGraph);
  }, 90_000);

  it('creates a missing worktree bucket, readable at public/*, before loading', async () => {
    const bucket = `church-reseed-${randomUUID()}`;
    const storage = {
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    };
    const client = s3Client(storage);
    try {
      const result = runReseed({
        databaseUrl: databaseUrlFor({ database: SCRATCH_DATABASE }),
        args: ['--anchor=2026-03-15'],
        bucket,
      });

      expect(result.status, result.output).toBe(0);
      expect(result.output.indexOf(`bucket ${bucket}: ready`)).toBeLessThan(
        result.output.indexOf('[3/5] load: ok'),
      );
      await client.send(new HeadBucketCommand({ Bucket: bucket }));
      const { Policy } = await client.send(
        new GetBucketPolicyCommand({ Bucket: bucket }),
      );
      expect(Policy).toContain(`arn:aws:s3:::${bucket}/public/*`);
    } finally {
      await s3Bucket({ ...storage, bucket })
        .deleteAll()
        .catch(() => {});
      await client
        .send(new DeleteBucketCommand({ Bucket: bucket }))
        .catch(() => {});
    }
  }, 60_000);

  it('defaults the anchor to today in the Church Timezone', () => {
    const before = currentChurchDay();
    const result = runReseed({
      databaseUrl: databaseUrlFor({ database: SCRATCH_DATABASE }),
    });
    const after = currentChurchDay();

    expect(result.status, result.output).toBe(0);
    const anchor = /anchor=(\d{4}-\d{2}-\d{2})/.exec(result.output)?.[1];
    expect([before, after]).toContain(anchor);
    // A full reseed: 34-66s against a remote PostgreSQL, like its siblings'.
  }, 60_000);

  it('refuses an invalid anchor before resolving or resetting anything', async () => {
    await plantSentinel({ database: SCRATCH_DATABASE });

    const result = runReseed({
      databaseUrl: databaseUrlFor({ database: SCRATCH_DATABASE }),
      args: ['--anchor=2026-02-30'],
    });

    expect(result.status).toBe(1);
    expect(result.output).toContain('Invalid --anchor "2026-02-30"');
    expect(result.output).not.toContain('purpose=development');
    expect(result.output).not.toContain('[1/5]');
    expect(
      await hasTable({ database: SCRATCH_DATABASE, table: SENTINEL_TABLE }),
    ).toBe(true);
  });

  it.each([
    {
      label: 'the E2E database',
      database: SCRATCH_E2E_DATABASE,
      probe: SENTINEL_TABLE,
    },
    {
      label: "another worktree's development database",
      database: OTHER_WORKTREE_DATABASE,
      probe: SENTINEL_TABLE,
    },
    {
      label: 'the integration database',
      database: new URL(integrationDatabaseUrl).pathname.slice(1),
      probe: 'organization',
    },
  ])('refuses $label before any reset', async ({ database, probe }) => {
    const result = runReseed({ databaseUrl: databaseUrlFor({ database }) });

    expect(result.status).toBe(1);
    expect(result.output).toContain('db:reseed:dev refused the target');
    expect(result.output).not.toContain('[1/5]');
    expect(result.output).not.toContain(credentials);
    expect(await hasTable({ database, table: probe })).toBe(true);
  });

  it.each([
    {
      label: 'an unknown database',
      databaseUrl: databaseUrlFor({ database: 'postgres' }),
    },
    {
      label: 'a production-like remote host',
      databaseUrl: databaseUrlFor({
        database: SCRATCH_DATABASE,
        host: 'db.example.com',
      }),
    },
  ])('refuses $label before any reset', ({ databaseUrl }) => {
    const result = runReseed({ databaseUrl });

    expect(result.status).toBe(1);
    expect(result.output).toContain('db:reseed:dev refused the target');
    expect(result.output).not.toContain('[1/5]');
    expect(result.output).not.toContain(credentials);
  });

  it('refuses a production runtime before any reset', async () => {
    await plantSentinel({ database: SCRATCH_DATABASE });

    const result = runReseed({
      databaseUrl: databaseUrlFor({ database: SCRATCH_DATABASE }),
      nodeEnv: 'production',
    });

    expect(result.status).toBe(1);
    expect(result.output).toContain('db:reseed:dev refused the target');
    expect(
      await hasTable({ database: SCRATCH_DATABASE, table: SENTINEL_TABLE }),
    ).toBe(true);
  });

  it('names the phase that failed and never reports success', () => {
    // A correctly named target whose database was never provisioned passes
    // every refusal check, then fails on the first connection: the reset.
    const result = runReseed({
      databaseUrl: databaseUrlFor({ database: ABSENT_DATABASE }),
      worktree: ABSENT_WORKTREE,
    });

    expect(result.status).toBe(1);
    expect(result.output).toContain('db:reseed:dev failed at phase "reset"');
    expect(result.output).not.toContain('db:reseed:dev complete');
  });
});
