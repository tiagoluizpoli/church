import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve } from 'node:path';

/**
 * Fails when drizzle-kit would generate a migration from the schema: a step
 * that changes no tables must generate nothing, and a step that names a
 * migration commits it, so this stays clean (spec #1536).
 */

const REPO_ROOT = resolve(import.meta.dir, '../..');
const DB_PACKAGE = join(REPO_ROOT, 'packages/db');
const CONFIG_FILE = 'drizzle.config.ts';
const SCRATCH_PREFIX = '.no-migration-check-';
const GENERATE_TIMEOUT_MS = 120_000;

interface NoMigrationInput {
  /** The drizzle-kit executable. */
  drizzleKit: string;
  /** The package whose drizzle config, schema and migrations are checked. */
  packageDirectory: string;
}

interface DrizzleConfig {
  out: string;
}

async function readOut(packageDirectory: string): Promise<string> {
  const module = (await import(join(packageDirectory, CONFIG_FILE))) as {
    default: DrizzleConfig;
  };
  return module.default.out;
}

function readSnapshot(directory: string): Map<string, string> {
  return new Map(
    readdirSync(directory, { recursive: true })
      .map(String)
      .filter((path) => !path.endsWith(CONFIG_FILE))
      .map((path) => join(directory, path))
      .filter((path) => statSync(path).isFile())
      .map((path) => [relative(directory, path), readFileSync(path, 'utf8')]),
  );
}

function getWrittenFiles(
  before: Map<string, string>,
  after: Map<string, string>,
): string[] {
  return [...after]
    .filter(([path, content]) => before.get(path) !== content)
    .map(([path]) => path)
    .sort();
}

/**
 * Runs drizzle-kit generate with the package's own config, its output folder
 * swapped for a scratch copy of the committed migration history, and lists
 * what it would write.
 */
export async function getNoMigrationFailures({
  drizzleKit,
  packageDirectory,
}: NoMigrationInput): Promise<string[]> {
  const out = await readOut(packageDirectory);
  const scratch = mkdtempSync(join(packageDirectory, SCRATCH_PREFIX));
  try {
    const committedMeta = join(packageDirectory, out, 'meta');
    if (existsSync(committedMeta)) {
      cpSync(committedMeta, join(scratch, 'meta'), { recursive: true });
    }
    const scratchOut = `./${relative(packageDirectory, scratch)}`;
    writeFileSync(
      join(scratch, CONFIG_FILE),
      `import config from '../${CONFIG_FILE}';\n\nexport default { ...config, out: '${scratchOut}' };\n`,
    );
    const before = readSnapshot(scratch);
    const generate = spawnSync(
      drizzleKit,
      ['generate', '--config', `${scratchOut}/${CONFIG_FILE}`],
      {
        cwd: packageDirectory,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: GENERATE_TIMEOUT_MS,
      },
    );
    if (generate.status !== 0) {
      return [
        `drizzle-kit generate failed (exit ${generate.status ?? generate.signal}):\n${generate.stdout}${generate.stderr}`,
      ];
    }
    return getWrittenFiles(before, readSnapshot(scratch)).map(
      (path) =>
        `drizzle-kit would write ${join(out, path)}: the schema differs from the committed migrations. A step that changes no tables must generate nothing; a step that changes tables commits its migration (\`bun run db:generate\` in packages/db).`,
    );
  } finally {
    rmSync(scratch, { force: true, recursive: true });
  }
}

if (import.meta.main) {
  const failures = await getNoMigrationFailures({
    drizzleKit: join(DB_PACKAGE, 'node_modules/.bin/drizzle-kit'),
    packageDirectory: DB_PACKAGE,
  });

  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}
