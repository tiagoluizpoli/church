import pg from 'pg';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createNonSuperuserRole,
  type NonSuperuserRole,
  roleSuite,
} from './non-superuser-role';
import {
  DatabaseDropError,
  dropDatabase,
  dropDatabases,
  isWorktreeDatabaseName,
  listMachineMarks,
  listWorktreeDatabases,
} from '@/drop-databases';
import { getIntegrationDatabaseUrl } from '@/integration-database-url';
import { integrationWorkerDatabaseName } from '@/integration-worker-database-name';
import { declaredScopedWorktree } from '@/machine-scope';
import { scratchDatabaseName } from '@/scratch-database-name';

const SCRATCH_DATABASES = (['dev', 'int', 'e2e'] as const).map((kind) =>
  scratchDatabaseName({ purpose: 'drop', kind }),
);
const KEPT_DATABASE = scratchDatabaseName({
  purpose: 'keep',
  kind: 'int',
});
// Worktree-scoped like the scratch names: worktrees share one server.
const WORKER_DATABASE = integrationWorkerDatabaseName({
  worktree: `${declaredScopedWorktree({ worktree: process.env.CHURCH_WORKTREE ?? 'unspecified' })}_drop`,
  workerId: 1,
});
const UNREACHABLE_SERVER_URL = 'postgresql://postgres:postgres@127.0.0.1:1';
// Under DROP DATABASE's own 5-second wait for other sessions to leave.
const BLOCKER_LIFETIME_MS = 1000;

const serverUrl = (() => {
  const url = new URL(getIntegrationDatabaseUrl());
  url.pathname = '/postgres';
  url.search = '';
  return url.toString();
})();

const describeCreatingRoles = await roleSuite({ serverUrl });

const adminPool = new pg.Pool({ connectionString: serverUrl, max: 1 });

interface DatabaseInput {
  database: string;
}

function databaseUrlFor(input: DatabaseInput): string {
  const url = new URL(serverUrl);
  url.pathname = `/${input.database}`;
  return url.toString();
}

async function databaseExists(input: DatabaseInput): Promise<boolean> {
  const result = await adminPool.query(
    'select 1 from pg_database where datname = $1',
    [input.database],
  );
  return result.rowCount === 1;
}

async function dropScratchDatabases(): Promise<void> {
  for (const database of [
    ...SCRATCH_DATABASES,
    KEPT_DATABASE,
    WORKER_DATABASE,
  ]) {
    await dropDatabase({ admin: adminPool, database });
  }
}

async function createScratchDatabases(): Promise<void> {
  for (const database of [
    ...SCRATCH_DATABASES,
    KEPT_DATABASE,
    WORKER_DATABASE,
  ]) {
    await adminPool.query(`create database "${database}"`);
  }
}

afterAll(async () => {
  await dropScratchDatabases();
  await adminPool.end();
});

describe('isWorktreeDatabaseName', () => {
  it.each([
    'church_feature_a_dev',
    'church_feature_a_int',
    'church_develop_e2e',
    'church_x__1a2b3c4d_int',
  ])('accepts the worktree database %s', (database) => {
    expect(isWorktreeDatabaseName({ database })).toBe(true);
  });

  it.each([
    'church',
    'church_test',
    'church_dev',
    'church_feature_a_prod',
    'postgres',
    'other_feature_a_dev',
    'church_Feature_dev',
    'church_feature-a_dev',
  ])('rejects %s', (database) => {
    expect(isWorktreeDatabaseName({ database })).toBe(false);
  });
});

describe('dropDatabases', () => {
  beforeEach(async () => {
    await dropScratchDatabases();
    await createScratchDatabases();
  });

  it('drops exactly the named databases and leaves every other one', async () => {
    const results = await dropDatabases({
      serverUrl,
      databases: SCRATCH_DATABASES,
    });

    expect(results).toEqual(
      SCRATCH_DATABASES.map((database) => ({ database, existed: true })),
    );
    for (const database of SCRATCH_DATABASES) {
      expect(await databaseExists({ database })).toBe(false);
    }
    expect(await databaseExists({ database: KEPT_DATABASE })).toBe(true);
  });

  it('drops a per-worker integration database', async () => {
    const results = await dropDatabases({
      serverUrl,
      databases: [WORKER_DATABASE],
    });

    expect(results).toEqual([{ database: WORKER_DATABASE, existed: true }]);
    expect(await databaseExists({ database: WORKER_DATABASE })).toBe(false);
    expect(await databaseExists({ database: KEPT_DATABASE })).toBe(true);
  });

  it('terminates active connections to a target before dropping it', async () => {
    const [target = ''] = SCRATCH_DATABASES;
    const session = new pg.Client({
      connectionString: databaseUrlFor({ database: target }),
    });
    session.on('error', () => {});
    await session.connect();

    try {
      await dropDatabases({ serverUrl, databases: [target] });

      expect(await databaseExists({ database: target })).toBe(false);
      await expect(session.query('select 1')).rejects.toThrow();
    } finally {
      await session.end().catch(() => {});
    }
  });

  it('reports a database that is already gone without failing', async () => {
    const [target = ''] = SCRATCH_DATABASES;
    await dropDatabases({ serverUrl, databases: [target] });

    const results = await dropDatabases({ serverUrl, databases: [target] });

    expect(results).toEqual([{ database: target, existed: false }]);
  });

  it.each([
    'church',
    'church_test',
    'postgres',
  ])('refuses %s before connecting', async (database) => {
    const failure = await dropDatabases({
      serverUrl: UNREACHABLE_SERVER_URL,
      databases: [...SCRATCH_DATABASES, database],
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(DatabaseDropError);
    expect((failure as DatabaseDropError).step).toBe('validate');
    expect((failure as DatabaseDropError).database).toBe(database);
    for (const scratch of SCRATCH_DATABASES) {
      expect(await databaseExists({ database: scratch })).toBe(true);
    }
  });

  it('reports an unreachable server as a connect failure', async () => {
    const failure = await dropDatabases({
      serverUrl: UNREACHABLE_SERVER_URL,
      databases: SCRATCH_DATABASES,
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(DatabaseDropError);
    expect((failure as DatabaseDropError).step).toBe('connect');
    expect((failure as Error).message).not.toContain('postgres:postgres@');
  });
});

describeCreatingRoles(
  'as a non-superuser role that owns only what it creates',
  () => {
    let role: NonSuperuserRole;

    beforeEach(async () => {
      await dropScratchDatabases();
      role = await createNonSuperuserRole({
        admin: adminPool,
        serverUrl,
        suite: 'drop',
      });
      const roleAdmin = new pg.Client({ connectionString: role.serverUrl });
      await roleAdmin.connect();
      try {
        for (const database of SCRATCH_DATABASES) {
          await roleAdmin.query(`create database "${database}"`);
          await roleAdmin.query(
            `comment on database "${database}" is 'church-machine:laptop'`,
          );
        }
      } finally {
        await roleAdmin.end();
      }
    });

    afterEach(async () => {
      await dropScratchDatabases();
      await role.drop();
    });

    it('lists and reads the marks of its databases, then drops one its own session holds open', async () => {
      const [target = ''] = SCRATCH_DATABASES;
      const sessionUrl = new URL(role.serverUrl);
      sessionUrl.pathname = `/${target}`;
      const session = new pg.Client({
        connectionString: sessionUrl.toString(),
      });
      session.on('error', () => {});
      await session.connect();

      try {
        const databases = await listWorktreeDatabases({
          serverUrl: role.serverUrl,
        });
        const marks = await listMachineMarks({ serverUrl: role.serverUrl });
        const dropped = await dropDatabases({
          serverUrl: role.serverUrl,
          databases: [target],
        });

        expect(databases).toEqual(expect.arrayContaining(SCRATCH_DATABASES));
        expect(marks.get(target)).toBe('laptop');
        expect(dropped).toEqual([{ database: target, existed: true }]);
        expect(await databaseExists({ database: target })).toBe(false);
      } finally {
        await session.end().catch(() => {});
      }
    });

    it('drops its database while a session it may not end leaves on its own, as autovacuum does', async () => {
      const [target = ''] = SCRATCH_DATABASES;
      const blocker = new pg.Client({
        connectionString: databaseUrlFor({ database: target }),
      });
      blocker.on('error', () => {});
      await blocker.connect();
      const blockerLeaves = new Promise((resolve) => {
        setTimeout(resolve, BLOCKER_LIFETIME_MS);
      }).then(() => blocker.end());

      try {
        const dropped = await dropDatabases({
          serverUrl: role.serverUrl,
          databases: [target],
        });

        expect(dropped).toEqual([{ database: target, existed: true }]);
        expect(await databaseExists({ database: target })).toBe(false);
      } finally {
        await blockerLeaves.catch(() => {});
      }
    });
  },
);

describe('listWorktreeDatabases', () => {
  beforeEach(async () => {
    await dropScratchDatabases();
    await createScratchDatabases();
  });

  it('lists the worktree databases and nothing outside that namespace', async () => {
    const databases = await listWorktreeDatabases({ serverUrl });

    expect(databases).toEqual(
      expect.arrayContaining([
        ...SCRATCH_DATABASES,
        KEPT_DATABASE,
        WORKER_DATABASE,
      ]),
    );
    expect(databases).not.toContain('church');
    expect(databases).not.toContain('postgres');
    expect(
      databases.every((database) => isWorktreeDatabaseName({ database })),
    ).toBe(true);
  });

  it('reads the machine marks of worktree databases and ignores other comments', async () => {
    const [marked = '', commented = ''] = SCRATCH_DATABASES;
    await adminPool.query(
      `comment on database "${marked}" is 'church-machine:laptop'`,
    );
    await adminPool.query(`comment on database "${commented}" is 'notes'`);

    const machineMarks = await listMachineMarks({ serverUrl });

    expect(machineMarks.get(marked)).toBe('laptop');
    expect(machineMarks.has(commented)).toBe(false);
    expect(machineMarks.has(KEPT_DATABASE)).toBe(false);
  });

  it('reports an unreachable server as a connect failure', async () => {
    const failure = await listWorktreeDatabases({
      serverUrl: UNREACHABLE_SERVER_URL,
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(DatabaseDropError);
    expect((failure as DatabaseDropError).step).toBe('connect');
  });
});
