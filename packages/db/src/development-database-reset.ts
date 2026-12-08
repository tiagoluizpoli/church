import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import type pg from 'pg';

const MIGRATIONS_FOLDER = join(
  dirname(fileURLToPath(import.meta.url)),
  'migrations',
);

export interface DevelopmentDatabasePoolInput {
  /** Connected to a target `getDevelopmentDatabaseUrl` already resolved. */
  pool: pg.Pool;
}

/** Drops every application table and the migration journal. Destructive:
 * callers resolve the target through `getDevelopmentDatabaseUrl` first. */
export async function dropDevelopmentSchema({
  pool,
}: DevelopmentDatabasePoolInput): Promise<void> {
  await pool.query(
    'DROP SCHEMA public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;',
  );
}

/** A `type`, not an interface: pg rows must be index-signature records. */
type JournalRow = {
  createdAt: string;
};

interface SqlLiteralInput {
  value: string;
}

function sqlLiteral({ value }: SqlLiteralInput): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/**
 * Drizzle's migrator, in three round trips instead of one per statement (686
 * for 91 migrations, 19 s against a database ~26 ms away): the same journal
 * table, skip rule and journal rows, and every pending migration in one
 * transaction. A multi-statement simple query runs as one implicit
 * transaction, so a failing statement rolls all of them back.
 */
export async function migrateDevelopmentSchema({
  pool,
}: DevelopmentDatabasePoolInput): Promise<void> {
  const migrations = readMigrationFiles({
    migrationsFolder: MIGRATIONS_FOLDER,
  });
  await pool.query(`CREATE SCHEMA IF NOT EXISTS "drizzle";
CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (
  id SERIAL PRIMARY KEY,
  hash text NOT NULL,
  created_at bigint
)`);
  const { rows } = await pool.query<JournalRow>(
    'select created_at as "createdAt" from "drizzle"."__drizzle_migrations" order by created_at desc limit 1',
  );
  const [lastDbMigration] = rows;
  const pending = migrations.filter(
    (migration) =>
      !lastDbMigration ||
      Number(lastDbMigration.createdAt) < migration.folderMillis,
  );
  if (pending.length === 0) return;
  const script = pending.flatMap((migration) => [
    ...migration.sql,
    `insert into "drizzle"."__drizzle_migrations" ("hash", "created_at") values(${sqlLiteral({ value: migration.hash })}, ${migration.folderMillis})`,
  ]);
  await pool.query(script.join(';\n'));
}
