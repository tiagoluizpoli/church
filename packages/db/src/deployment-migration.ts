import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DrizzleQueryError } from 'drizzle-orm/errors';
import type { Logger } from 'drizzle-orm/logger';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import {
  type DeploymentPreflightInput,
  type Journal,
  lastAppliedMigration,
} from './deployment-preflight';

/**
 * Applies a deployment's pending migrations with the migrator `drizzle-kit
 * migrate` itself uses: the same ledger, one transaction for all of them.
 * drizzle-kit exits without the reason of a failure; this one names the
 * migration and prints PostgreSQL's message.
 */

interface MigrationFailureInput {
  message: string;
  /** True only when it is certain that no pending migration was applied. */
  nothingApplied: boolean;
}

export class DeploymentMigrationFailure extends Error {
  readonly nothingApplied: boolean;

  constructor(input: MigrationFailureInput) {
    super(input.message);
    this.nothingApplied = input.nothingApplied;
  }
}

/**
 * PostgreSQL's own message and code. Its `detail`, the statement and the
 * parameters can hold row data, and a network error's message holds the
 * address, so none of those is ever part of it.
 */
export function failureReason(error: unknown): string {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  if (cause instanceof pg.DatabaseError) {
    return `${cause.message} (SQLSTATE ${cause.code})`;
  }
  if (!(cause instanceof Error)) return 'unknown error';
  const { code } = cause as NodeJS.ErrnoException;
  return code ?? cause.message;
}

/** Follows the migrator's statements to know which migration one belongs to. */
class MigrationProgress implements Logger {
  began = false;
  private sent = 0;

  /** The migration of each statement, its ledger insert included. */
  constructor(private readonly statementTags: string[]) {}

  logQuery(query: string): void {
    if (query === 'begin') this.began = true;
    else if (this.began && query !== 'rollback') this.sent += 1;
  }

  /** Undefined once every statement was sent, so at the final commit. */
  current(): string | undefined {
    return this.statementTags[this.sent - 1];
  }
}

function rolledBack(error: unknown): boolean {
  // The migrator throws the failed statement's error only after its ROLLBACK
  // went through; when that fails too, it throws the ROLLBACK's error.
  return (
    error instanceof DrizzleQueryError &&
    error.query !== 'rollback' &&
    error.cause instanceof pg.DatabaseError
  );
}

/** Returns the migrations it applied, by name. */
export async function runDeploymentMigrations(
  input: DeploymentPreflightInput,
): Promise<string[]> {
  const { databaseUrl, migrationsFolder } = input;
  const journalPath = join(migrationsFolder, 'meta/_journal.json');
  const { entries } = JSON.parse(readFileSync(journalPath, 'utf8')) as Journal;
  const files = readMigrationFiles({ migrationsFolder });

  const client = new pg.Client({ connectionString: databaseUrl });
  // A lost connection also fails the running query, which reports it.
  client.on('error', () => undefined);
  await client.connect();
  try {
    const lastApplied = await lastAppliedMigration(client);
    const pending = entries
      .map(({ tag, when }, index) => ({
        tag,
        when,
        statements: files[index]?.sql.length ?? 0,
      }))
      .filter(({ when }) => when > lastApplied);
    const progress = new MigrationProgress(
      pending.flatMap(({ tag, statements }) =>
        Array<string>(statements + 1).fill(tag),
      ),
    );
    try {
      await migrate(drizzle(client, { logger: progress }), {
        migrationsFolder,
      });
    } catch (error) {
      const tag = progress.current();
      const nothingApplied = !progress.began || rolledBack(error);
      let place = 'Preparing the migrations';
      if (progress.began) {
        place = tag ? `Migration ${tag}` : 'Committing the migrations';
      }
      const message = `${place} failed: ${failureReason(error)}`;
      throw new DeploymentMigrationFailure({ message, nothingApplied });
    }
    return pending.map(({ tag }) => tag);
  } finally {
    await client.end();
  }
}
