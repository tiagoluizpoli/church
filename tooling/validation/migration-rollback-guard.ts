import { readdirSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';

const REPO_ROOT = resolve(import.meta.dir, '../..');
const MIGRATIONS = 'packages/db/src/migrations';
/**
 * The last migration written before this guard: applied migrations are never
 * edited, so 0000 to this one stay unchecked. Never raise it.
 */
const LAST_UNCHECKED_MIGRATION = 93;
const ALLOWED_LINES =
  '"-- rollback-compatible: <why the previous application still works>"' +
  ' or "-- rollback-incompatible: <why>"';
const RULE = 'docs/agents/backend.md, "Rollback-compatible migrations"';
/** A marker line; `deploy.ts` honours only `compatible`, and only as `: <reason>`. */
const MARKER = /^-- rollback-(compatible|incompatible):(.*)$/gm;
const REASON = /^ \S/;

interface MigrationFiles {
  /** SQL contents by repository path. */
  migrations: Record<string, string>;
}

function getFileFailures([path, sql]: [string, string]): string[] {
  const markers = [...sql.matchAll(MARKER)];
  if (markers.length === 0) {
    return [`${path}: declare on its own line ${ALLOWED_LINES} (${RULE})`];
  }
  if (new Set(markers.map(([, kind]) => kind)).size > 1) {
    return [
      `${path}: declares both markers; keep exactly one of ${ALLOWED_LINES}`,
    ];
  }
  return markers
    .filter(([, , reason]) => !REASON.test(reason ?? ''))
    .map(
      ([, kind]) =>
        `${path}: "-- rollback-${kind}:" needs one space and a reason after the colon`,
    );
}

export function readMigrationFiles(): MigrationFiles {
  const directory = resolve(REPO_ROOT, MIGRATIONS);
  return {
    migrations: Object.fromEntries(
      readdirSync(directory)
        .filter((name) => name.endsWith('.sql'))
        .map((name) => [
          `${MIGRATIONS}/${name}`,
          readFileSync(resolve(directory, name), 'utf8'),
        ]),
    ),
  };
}

function isChecked([path]: [string, string]): boolean {
  const number = /^(\d+)_/.exec(basename(path))?.[1];
  return number === undefined || Number(number) > LAST_UNCHECKED_MIGRATION;
}

export function getMigrationRollbackFailures({
  migrations,
}: MigrationFiles): string[] {
  return Object.entries(migrations).filter(isChecked).flatMap(getFileFailures);
}

if (import.meta.main) {
  const failures = getMigrationRollbackFailures(readMigrationFiles());

  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}
