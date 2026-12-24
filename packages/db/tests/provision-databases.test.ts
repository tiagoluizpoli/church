import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createNonSuperuserRole,
  type NonSuperuserRole,
  roleSuite,
} from './non-superuser-role';
import { dropDatabase } from '@/drop-databases';
import { getIntegrationDatabaseUrl } from '@/integration-database-url';
import { integrationWorkerDatabaseName } from '@/integration-worker-database-name';
import {
  cloneDatabasesFromTemplate,
  DatabaseProvisioningError,
  PROVISIONING_LOCK_KEY,
  provisionDatabases,
} from '@/provision-databases';
import { worktreeOrUnspecified } from '@/purpose-database-url-guard';
import { scratchDatabaseName } from '@/scratch-database-name';

const SCRATCH_DATABASES = (['dev', 'int', 'e2e'] as const).map((kind) =>
  scratchDatabaseName({ purpose: 'prov', kind }),
);
const [DEV_DATABASE = '', INT_DATABASE = '', E2E_DATABASE = ''] =
  SCRATCH_DATABASES;
// A worker id no suite uses: the server's clones are w1..w2 and per-run clones use a pid,
// and suites now run in parallel, so reusing a live name would drop another suite's database.
const WORKER_DATABASE = integrationWorkerDatabaseName({
  worktree: worktreeOrUnspecified(),
  workerId: 99,
});
const LOCK_WAIT_MS = 300;
const POLL_INTERVAL_MS = 50;
const POLL_TIMEOUT_MS = 30_000;
const POOL_CLOSE_RACE_DATABASE_COUNT = 10;
const POOL_CLOSE_RACE_ITERATIONS = 10;
// 100 databases created and 200 drops: about 7s alone, over 30s beside the other suites.
const POOL_CLOSE_RACE_TIMEOUT_MS = 120_000;
const POOL_CLOSE_RACE_DATABASES = Array.from(
  { length: POOL_CLOSE_RACE_DATABASE_COUNT },
  (_, index) =>
    scratchDatabaseName({ purpose: `pool_close_race_${index}`, kind: 'dev' }),
);
// The first migration creates this enum; an existing one makes it fail.
const CONFLICTING_TYPE = '"public"."assignment_status"';

interface MigrationJournal {
  entries: unknown[];
}

const journal = JSON.parse(
  readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      '../src/migrations/meta/_journal.json',
    ),
    'utf8',
  ),
) as MigrationJournal;

const integrationDatabaseUrl = getIntegrationDatabaseUrl();
const describeCreatingRoles = await roleSuite({
  serverUrl: integrationDatabaseUrl,
});

interface DatabaseInput {
  database: string;
}

function databaseUrlFor(input: DatabaseInput): string {
  const url = new URL(integrationDatabaseUrl);
  url.pathname = `/${input.database}`;
  url.search = '';
  return url.toString();
}

interface UntilInput<T> {
  read: () => Promise<T | undefined>;
}

/** Polls until `read` answers, so a test waits on server state, never on a guessed delay. */
async function until<T>({ read }: UntilInput<T>): Promise<T> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  for (;;) {
    const value = await read();
    if (value !== undefined) return value;
    if (Date.now() > deadline)
      throw new Error('Timed out waiting on the server');
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

interface ObserverInput {
  observer: pg.Client;
}

/** When the running CREATE DATABASE of the worker clone started, if one runs. */
async function workerCreateStart({
  observer,
}: ObserverInput): Promise<string | undefined> {
  const { rows } = await observer.query<{ started: string }>(
    `select query_start::text as started from pg_stat_activity
     where state = 'active' and query like $1`,
    [`create database "${WORKER_DATABASE}"%`],
  );
  return rows[0]?.started;
}

const scratchUrls = SCRATCH_DATABASES.map((database) =>
  databaseUrlFor({ database }),
);

const adminPool = new pg.Pool({
  connectionString: databaseUrlFor({ database: 'postgres' }),
  max: POOL_CLOSE_RACE_DATABASE_COUNT * 2,
});

interface QueryDatabaseInput extends DatabaseInput {
  sql: string;
  racePoolClose?: () => Promise<void>;
}

async function queryDatabase(
  input: QueryDatabaseInput,
): Promise<pg.QueryResult> {
  const pool = new pg.Pool({
    connectionString: databaseUrlFor({ database: input.database }),
    max: 1,
  });
  try {
    return await pool.query(input.sql);
  } finally {
    // pool.end() resolves before its client's socket closes, so a later force-drop can still kill that client (57P01).
    pool.on('error', () => {});
    const forceDrop = input.racePoolClose?.();
    const close = pool.end();
    await forceDrop;
    await close;
  }
}

async function databaseExists(input: DatabaseInput): Promise<boolean> {
  const result = await adminPool.query(
    'select 1 from pg_database where datname = $1',
    [input.database],
  );
  return result.rowCount === 1;
}

async function databaseComment(input: DatabaseInput): Promise<string | null> {
  const result = await adminPool.query(
    "select shobj_description(oid, 'pg_database') as comment from pg_database where datname = $1",
    [input.database],
  );
  return result.rows[0].comment;
}

async function appliedMigrations(input: DatabaseInput): Promise<number> {
  const result = await queryDatabase({
    database: input.database,
    sql: 'select count(*)::int as count from drizzle.__drizzle_migrations',
  });
  return result.rows[0].count;
}

/**
 * Rows across every application table: bootstrap must not seed data. The Price
 * Table and the Terms of Use versions are platform data their migrations write
 * (spec #1550), counted apart.
 */
async function applicationRows(input: DatabaseInput): Promise<number> {
  const tables = await queryDatabase({
    database: input.database,
    sql: "select tablename from pg_tables where schemaname = 'public' and tablename not in ('price_table', 'terms_version')",
  });
  expect(tables.rowCount).toBeGreaterThan(0);

  const counts = await queryDatabase({
    database: input.database,
    sql: tables.rows
      .map((row) => `select count(*)::int as count from "${row.tablename}"`)
      .join(' union all '),
  });
  return counts.rows.reduce((sum, row) => sum + row.count, 0);
}

async function dropScratchDatabases(): Promise<void> {
  for (const database of [
    ...SCRATCH_DATABASES,
    WORKER_DATABASE,
    ...POOL_CLOSE_RACE_DATABASES,
  ]) {
    await dropDatabase({ admin: adminPool, database });
  }
}

describe('provisionDatabases', () => {
  beforeEach(dropScratchDatabases);

  afterAll(async () => {
    await dropScratchDatabases();
    await adminPool.end();
  });

  it('creates and migrates every target without seeding application data', async () => {
    const results = await provisionDatabases({ databaseUrls: scratchUrls });

    expect(results).toEqual(
      SCRATCH_DATABASES.map((database) => ({ database, created: true })),
    );
    for (const database of SCRATCH_DATABASES) {
      expect(await appliedMigrations({ database })).toBe(
        journal.entries.length,
      );
      expect(await applicationRows({ database })).toBe(0);
      const prices = await queryDatabase({
        database,
        sql: 'select price_reais from price_table order by member_range',
      });
      expect(prices.rows.map((row) => row.price_reais)).toEqual([
        50, 99, 139, 188, 267, 376,
      ]);
      const terms = await queryDatabase({
        database,
        sql: 'select version from terms_version',
      });
      expect(terms.rows.map((row) => row.version)).toEqual(['1']);
    }
  });

  it('reuses databases that already exist when rerun', async () => {
    await provisionDatabases({ databaseUrls: scratchUrls });

    const results = await provisionDatabases({ databaseUrls: scratchUrls });

    expect(results.map((result) => result.created)).toEqual([
      false,
      false,
      false,
    ]);
    expect(await appliedMigrations({ database: E2E_DATABASE })).toBe(
      journal.entries.length,
    );
  });

  it('is safe when two bootstraps run concurrently', async () => {
    const [first, second] = await Promise.all([
      provisionDatabases({ databaseUrls: scratchUrls }),
      provisionDatabases({ databaseUrls: scratchUrls }),
    ]);

    const createdBy = SCRATCH_DATABASES.map(
      (_, index) =>
        Number(first[index]?.created) + Number(second[index]?.created),
    );
    expect(createdBy).toEqual([1, 1, 1]);
    for (const database of SCRATCH_DATABASES) {
      expect(await appliedMigrations({ database })).toBe(
        journal.entries.length,
      );
    }
  });

  it('reports the failed step, keeps completed state, and succeeds once rerun', async () => {
    await adminPool.query(`create database "${INT_DATABASE}"`);
    await queryDatabase({
      database: INT_DATABASE,
      sql: `create type ${CONFLICTING_TYPE} as enum ('conflict')`,
    });

    const failure = await provisionDatabases({
      databaseUrls: scratchUrls,
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(DatabaseProvisioningError);
    expect((failure as DatabaseProvisioningError).step).toBe('migrate');
    expect((failure as DatabaseProvisioningError).database).toBe(INT_DATABASE);
    expect((failure as Error).message).toContain(`migrate ${INT_DATABASE}`);
    const { username, password } = new URL(integrationDatabaseUrl);
    expect((failure as Error).message).not.toContain(
      `${username}:${password}@`,
    );
    expect(await appliedMigrations({ database: DEV_DATABASE })).toBe(
      journal.entries.length,
    );
    expect(await databaseExists({ database: INT_DATABASE })).toBe(true);

    await queryDatabase({
      database: INT_DATABASE,
      sql: `drop type ${CONFLICTING_TYPE}`,
    });
    await provisionDatabases({ databaseUrls: scratchUrls });

    for (const database of SCRATCH_DATABASES) {
      expect(await appliedMigrations({ database })).toBe(
        journal.entries.length,
      );
    }
  });

  it('marks every database with the shared-mode machine, including existing ones', async () => {
    await adminPool.query(`create database "${INT_DATABASE}"`);

    await provisionDatabases({ databaseUrls: scratchUrls, machine: 'laptop' });

    for (const database of SCRATCH_DATABASES) {
      expect(await databaseComment({ database })).toBe('church-machine:laptop');
    }
  });

  it('leaves databases unmarked in local mode', async () => {
    await provisionDatabases({ databaseUrls: scratchUrls });

    expect(await databaseComment({ database: DEV_DATABASE })).toBeNull();
  });

  it('marks an integration worker clone with the shared-mode machine', async () => {
    await provisionDatabases({
      databaseUrls: [databaseUrlFor({ database: INT_DATABASE })],
    });

    await cloneDatabasesFromTemplate({
      templateUrl: databaseUrlFor({ database: INT_DATABASE }),
      databaseNames: [WORKER_DATABASE],
      machine: 'laptop',
    });

    expect(await databaseComment({ database: WORKER_DATABASE })).toBe(
      'church-machine:laptop',
    );
  });

  it('refuses a database outside the managed namespace before connecting', async () => {
    const failure = await provisionDatabases({
      databaseUrls: [databaseUrlFor({ database: 'postgres' })],
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(DatabaseProvisioningError);
    expect((failure as DatabaseProvisioningError).step).toBe('validate');
  });

  it('clones a migrated template for an integration worker without rerunning migrations', async () => {
    await provisionDatabases({
      databaseUrls: [databaseUrlFor({ database: INT_DATABASE })],
    });

    const results = await cloneDatabasesFromTemplate({
      templateUrl: databaseUrlFor({ database: INT_DATABASE }),
      databaseNames: [WORKER_DATABASE],
    });

    expect(results).toEqual([{ database: WORKER_DATABASE, replaced: false }]);
    expect(await appliedMigrations({ database: WORKER_DATABASE })).toBe(
      journal.entries.length,
    );
  });

  it('rejects a stale template before cloning and leaves the template untouched', async () => {
    await provisionDatabases({
      databaseUrls: [databaseUrlFor({ database: INT_DATABASE })],
    });
    await queryDatabase({
      database: INT_DATABASE,
      sql: 'delete from drizzle.__drizzle_migrations where id = (select max(id) from drizzle.__drizzle_migrations)',
    });

    const failure = await cloneDatabasesFromTemplate({
      templateUrl: databaseUrlFor({ database: INT_DATABASE }),
      databaseNames: [WORKER_DATABASE],
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(DatabaseProvisioningError);
    const { step, message } = failure as DatabaseProvisioningError;
    expect(step).toBe('verify');
    expect(message).toContain(`/${INT_DATABASE}`);
    expect(message).not.toContain('@');
    expect(message).toContain(
      `Expected ${journal.entries.length} migrations, template has applied ${journal.entries.length - 1}`,
    );
    expect(message).toContain((journal.entries.at(-1) as { tag: string }).tag);
    expect(message).toContain('bun run db:bootstrap');
    expect(await databaseExists({ database: WORKER_DATABASE })).toBe(false);
    expect(await appliedMigrations({ database: INT_DATABASE })).toBe(
      journal.entries.length - 1,
    );
  });

  it('rejects a template whose ledger has the right count but another branch’s migration', async () => {
    await provisionDatabases({
      databaseUrls: [databaseUrlFor({ database: INT_DATABASE })],
    });
    await queryDatabase({
      database: INT_DATABASE,
      sql: "update drizzle.__drizzle_migrations set hash = 'other-branch', created_at = created_at + 1 where id = (select max(id) from drizzle.__drizzle_migrations)",
    });

    const failure = await cloneDatabasesFromTemplate({
      templateUrl: databaseUrlFor({ database: INT_DATABASE }),
      databaseNames: [WORKER_DATABASE],
    }).catch((error: unknown) => error);

    expect((failure as DatabaseProvisioningError).step).toBe('verify');
    expect((failure as DatabaseProvisioningError).message).toContain(
      'migrated by another branch',
    );
    expect(await databaseExists({ database: WORKER_DATABASE })).toBe(false);
  });

  it('names a migration edited after it was applied and says to drop the database', async () => {
    await provisionDatabases({
      databaseUrls: [databaseUrlFor({ database: INT_DATABASE })],
    });
    await queryDatabase({
      database: INT_DATABASE,
      sql: "update drizzle.__drizzle_migrations set hash = 'before-the-edit' where id = (select max(id) from drizzle.__drizzle_migrations)",
    });

    const failure = await cloneDatabasesFromTemplate({
      templateUrl: databaseUrlFor({ database: INT_DATABASE }),
      databaseNames: [WORKER_DATABASE],
    }).catch((error: unknown) => error);

    const { message } = failure as DatabaseProvisioningError;
    const { tag } = journal.entries.at(-1) as { tag: string };
    expect(message).toContain(`Edited after it was applied: ${tag}.`);
    expect(message).toContain(
      `Drop this worktree's database "${INT_DATABASE}"`,
    );
    expect(message).toContain('bun run db:bootstrap');
    expect(message).toContain('Missing from the template: none.');
    expect(message).toContain('Applied but unknown to this branch: none.');
    expect(message).not.toContain('another branch');
    expect(await databaseExists({ database: WORKER_DATABASE })).toBe(false);
  });

  it('waits for the provisioning lock before cloning', async () => {
    await provisionDatabases({
      databaseUrls: [databaseUrlFor({ database: INT_DATABASE })],
    });
    const holder = new pg.Client({
      connectionString: databaseUrlFor({ database: 'postgres' }),
    });
    await holder.connect();
    await holder.query('select pg_advisory_lock($1)', [PROVISIONING_LOCK_KEY]);

    try {
      let cloned = false;
      const cloning = cloneDatabasesFromTemplate({
        templateUrl: databaseUrlFor({ database: INT_DATABASE }),
        databaseNames: [WORKER_DATABASE],
      }).then(() => {
        cloned = true;
      });

      await new Promise((resolve) => setTimeout(resolve, LOCK_WAIT_MS));
      expect(cloned).toBe(false);
      expect(await databaseExists({ database: WORKER_DATABASE })).toBe(false);

      await holder.query('select pg_advisory_unlock($1)', [
        PROVISIONING_LOCK_KEY,
      ]);
      await cloning;
      expect(await databaseExists({ database: WORKER_DATABASE })).toBe(true);
    } finally {
      await holder.end();
    }
  });

  it('outwaits a session that leaves the template after PostgreSQL stops waiting', async () => {
    await provisionDatabases({
      databaseUrls: [databaseUrlFor({ database: INT_DATABASE })],
    });
    const occupant = new pg.Client({
      connectionString: databaseUrlFor({ database: INT_DATABASE }),
    });
    await occupant.connect();
    const observer = new pg.Client({
      connectionString: databaseUrlFor({ database: 'postgres' }),
    });
    await observer.connect();
    try {
      // Only the occupant on the template: a new database's TimescaleDB scheduler has left.
      await until({
        read: async () => {
          const { rows } = await observer.query<{ sessions: number }>(
            'select count(*)::int as sessions from pg_stat_activity where datname = $1',
            [INT_DATABASE],
          );
          return rows[0]?.sessions === 1 ? true : undefined;
        },
      });

      const cloning = cloneDatabasesFromTemplate({
        templateUrl: databaseUrlFor({ database: INT_DATABASE }),
        databaseNames: [WORKER_DATABASE],
      });
      // The occupant leaves only once PostgreSQL gave up on the first attempt and the retry runs.
      const first = await until({
        read: () => workerCreateStart({ observer }),
      });
      await until({
        read: async () => {
          const started = await workerCreateStart({ observer });
          return started && started !== first ? started : undefined;
        },
      });
      await occupant.end();

      await expect(cloning).resolves.toEqual([
        { database: WORKER_DATABASE, replaced: false },
      ]);
      expect(await databaseExists({ database: WORKER_DATABASE })).toBe(true);
    } finally {
      await observer.end();
    }
  });

  it('keeps the template closed to new sessions while cloning it, then reopens it', async () => {
    await provisionDatabases({
      databaseUrls: [databaseUrlFor({ database: INT_DATABASE })],
    });
    const occupant = new pg.Client({
      connectionString: databaseUrlFor({ database: INT_DATABASE }),
    });
    await occupant.connect();
    const observer = new pg.Client({
      connectionString: databaseUrlFor({ database: 'postgres' }),
    });
    await observer.connect();
    const allowsConnections = async () => {
      const { rows } = await observer.query<{ datallowconn: boolean }>(
        'select datallowconn from pg_database where datname = $1',
        [INT_DATABASE],
      );
      return rows[0]?.datallowconn;
    };
    try {
      const cloning = cloneDatabasesFromTemplate({
        templateUrl: databaseUrlFor({ database: INT_DATABASE }),
        databaseNames: [WORKER_DATABASE],
      });
      // The occupant holds the attempt in PostgreSQL's wait for sessions to leave.
      await until({ read: () => workerCreateStart({ observer }) });

      // A preloaded TimescaleDB restarts a scheduler only on a template that takes connections.
      expect(await allowsConnections()).toBe(false);
      await occupant.end();
      await expect(cloning).resolves.toEqual([
        { database: WORKER_DATABASE, replaced: false },
      ]);
      expect(await allowsConnections()).toBe(true);
    } finally {
      await observer.end();
    }
  });

  it('reopens a template that a killed clone left closed', async () => {
    await provisionDatabases({
      databaseUrls: [databaseUrlFor({ database: INT_DATABASE })],
    });
    await adminPool.query(
      `alter database "${INT_DATABASE}" allow_connections false`,
    );

    const results = await cloneDatabasesFromTemplate({
      templateUrl: databaseUrlFor({ database: INT_DATABASE }),
      databaseNames: [WORKER_DATABASE],
    });

    expect(results).toEqual([{ database: WORKER_DATABASE, replaced: false }]);
    expect(await appliedMigrations({ database: INT_DATABASE })).toBe(
      journal.entries.length,
    );
  });

  it('names the template and what to stop when it is in use', async () => {
    await provisionDatabases({
      databaseUrls: [databaseUrlFor({ database: INT_DATABASE })],
    });
    const occupant = new pg.Client({
      connectionString: databaseUrlFor({ database: INT_DATABASE }),
    });
    await occupant.connect();

    try {
      const failure = await cloneDatabasesFromTemplate({
        templateUrl: databaseUrlFor({ database: INT_DATABASE }),
        databaseNames: [WORKER_DATABASE],
      }).catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(DatabaseProvisioningError);
      expect((failure as DatabaseProvisioningError).message).toContain(
        `The template "${INT_DATABASE}" has other connections open`,
      );
      expect((failure as DatabaseProvisioningError).message).toContain(
        'Stop whatever is connected to it',
      );
    } finally {
      await occupant.end();
    }
  });

  it(
    'survives force-drops that race a closing query pool',
    async () => {
      for (
        let iteration = 0;
        iteration < POOL_CLOSE_RACE_ITERATIONS;
        iteration++
      ) {
        await Promise.all(
          POOL_CLOSE_RACE_DATABASES.map(async (database) => {
            await dropDatabase({ admin: adminPool, database });
            await adminPool.query(`create database "${database}"`);
            await queryDatabase({
              database,
              sql: 'select 1',
              racePoolClose: async () => {
                await dropDatabase({ admin: adminPool, database });
              },
            });
          }),
        );
      }
    },
    POOL_CLOSE_RACE_TIMEOUT_MS,
  );

  describeCreatingRoles(
    'as a non-superuser role that owns only what it creates',
    () => {
      let role: NonSuperuserRole;

      interface RoleUrlInput extends DatabaseInput {
        role: NonSuperuserRole;
      }

      function roleUrlFor(input: RoleUrlInput): string {
        const url = new URL(input.role.serverUrl);
        url.pathname = `/${input.database}`;
        url.search = '';
        return url.toString();
      }

      beforeEach(async () => {
        role = await createNonSuperuserRole({
          admin: adminPool,
          serverUrl: integrationDatabaseUrl,
          suite: 'provision',
        });
      });

      afterEach(async () => {
        await dropScratchDatabases();
        await role.drop();
      });

      it('creates, marks and migrates its databases, then clones and marks a worker', async () => {
        const urls = SCRATCH_DATABASES.map((database) =>
          roleUrlFor({ role, database }),
        );

        const provisioned = await provisionDatabases({
          databaseUrls: urls,
          machine: 'laptop',
        });
        const clones = await cloneDatabasesFromTemplate({
          templateUrl: roleUrlFor({ role, database: INT_DATABASE }),
          databaseNames: [WORKER_DATABASE],
          machine: 'laptop',
        });

        expect(provisioned).toEqual(
          SCRATCH_DATABASES.map((database) => ({ database, created: true })),
        );
        expect(clones).toEqual([
          { database: WORKER_DATABASE, replaced: false },
        ]);
        for (const database of [...SCRATCH_DATABASES, WORKER_DATABASE]) {
          expect(await databaseComment({ database })).toBe(
            'church-machine:laptop',
          );
          expect(await appliedMigrations({ database })).toBe(
            journal.entries.length,
          );
        }
        const owners = await adminPool.query(
          'select pg_get_userbyid(datdba) as owner from pg_database where datname = any($1)',
          [SCRATCH_DATABASES],
        );
        expect(owners.rows.map(({ owner }) => owner)).toEqual(
          SCRATCH_DATABASES.map(() => role.name),
        );
      });

      it('replaces its own worker clone that has a session open', async () => {
        await provisionDatabases({
          databaseUrls: [roleUrlFor({ role, database: INT_DATABASE })],
        });
        const templateUrl = roleUrlFor({ role, database: INT_DATABASE });
        await cloneDatabasesFromTemplate({
          templateUrl,
          databaseNames: [WORKER_DATABASE],
        });
        const session = new pg.Client({
          connectionString: roleUrlFor({ role, database: WORKER_DATABASE }),
        });
        session.on('error', () => {});
        await session.connect();

        try {
          const clones = await cloneDatabasesFromTemplate({
            templateUrl,
            databaseNames: [WORKER_DATABASE],
          });

          expect(clones).toEqual([
            { database: WORKER_DATABASE, replaced: true },
          ]);
        } finally {
          await session.end().catch(() => {});
        }
      });
    },
  );
});
