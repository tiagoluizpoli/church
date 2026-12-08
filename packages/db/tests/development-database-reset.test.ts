import { readMigrationFiles } from 'drizzle-orm/migrator';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { migrateDevelopmentSchema } from '@/development-database-reset';
import { dropDatabase } from '@/drop-databases';
import { getIntegrationDatabaseUrl } from '@/integration-database-url';
import { scratchDatabaseName } from '@/scratch-database-name';

const MIGRATIONS_FOLDER = new URL('../src/migrations', import.meta.url)
  .pathname;
const SCRATCH_DATABASE = scratchDatabaseName({
  purpose: 'migrate_dev',
  kind: 'dev',
});
/**
 * Round trips one migration of an empty schema may take: drizzle's migrator
 * sends each statement on its own (685 for 91 migrations), 19 s at ~26 ms.
 */
const MIGRATE_STATEMENT_BUDGET = 5;

interface DatabaseInput {
  database: string;
}

function databaseUrlFor({ database }: DatabaseInput): string {
  const url = new URL(getIntegrationDatabaseUrl());
  url.pathname = `/${database}`;
  url.search = '';
  return url.toString();
}

/** A `type`, not an interface: pg rows must be index-signature records. */
type JournalRow = {
  hash: string;
  createdAt: string;
};

/** A `type`, not an interface: pg rows must be index-signature records. */
type ColumnRow = {
  tableSchema: string;
  tableName: string;
  columnName: string;
  dataType: string;
  isNullable: string;
  columnDefault: string | null;
};

interface PoolInput {
  pool: pg.Pool;
}

async function journalOf({ pool }: PoolInput): Promise<JournalRow[]> {
  const result = await pool.query<JournalRow>(
    'select hash, created_at as "createdAt" from drizzle.__drizzle_migrations order by id',
  );
  return result.rows;
}

/** Every column the migrations made, as a comparable catalog. */
async function columnsOf({ pool }: PoolInput): Promise<ColumnRow[]> {
  const result = await pool.query<ColumnRow>(
    `select table_schema as "tableSchema", table_name as "tableName",
            column_name as "columnName", data_type as "dataType",
            is_nullable as "isNullable", column_default as "columnDefault"
       from information_schema.columns
      where table_schema in ('public', 'drizzle')
      order by table_schema, table_name, column_name`,
  );
  return result.rows;
}

const adminPool = new pg.Pool({
  connectionString: databaseUrlFor({ database: 'postgres' }),
  max: 1,
});
const scratchPool = new pg.Pool({
  connectionString: databaseUrlFor({ database: SCRATCH_DATABASE }),
  max: 1,
});
/** Migrated by drizzle's own migrator when the worktree was bootstrapped. */
const drizzleMigratedPool = new pg.Pool({
  connectionString: getIntegrationDatabaseUrl(),
  max: 1,
});

describe('migrateDevelopmentSchema', () => {
  let statements: number;

  beforeAll(async () => {
    await dropDatabase({ admin: adminPool, database: SCRATCH_DATABASE });
    await adminPool.query(`create database "${SCRATCH_DATABASE}"`);
    const queries = vi.spyOn(pg.Client.prototype, 'query');
    try {
      await migrateDevelopmentSchema({ pool: scratchPool });
      statements = queries.mock.calls.length;
    } finally {
      queries.mockRestore();
    }
  }, 120_000);

  afterAll(async () => {
    await scratchPool.end();
    await drizzleMigratedPool.end();
    await dropDatabase({ admin: adminPool, database: SCRATCH_DATABASE });
    await adminPool.end();
  });

  it('migrates an empty schema in a handful of round trips', () => {
    expect(statements).toBeLessThanOrEqual(MIGRATE_STATEMENT_BUDGET);
  });

  it("journals every migration as drizzle's migrator does", async () => {
    const migrations = readMigrationFiles({
      migrationsFolder: MIGRATIONS_FOLDER,
    });

    expect(await journalOf({ pool: scratchPool })).toEqual(
      migrations.map((migration) => ({
        hash: migration.hash,
        createdAt: String(migration.folderMillis),
      })),
    );
  });

  it('builds the same columns as a database drizzle migrated', async () => {
    expect(await columnsOf({ pool: scratchPool })).toEqual(
      await columnsOf({ pool: drizzleMigratedPool }),
    );
  });

  it('applies nothing again once the journal is current', async () => {
    const before = await journalOf({ pool: scratchPool });

    await migrateDevelopmentSchema({ pool: scratchPool });

    expect(await journalOf({ pool: scratchPool })).toEqual(before);
  });
});
