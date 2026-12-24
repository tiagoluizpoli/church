import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { getNoMigrationFailures } from '../../validation/no-migration-guard';

/**
 * Each case runs the real drizzle-kit against a disposable package whose
 * committed migrations match its schema, borrowing `@church/db`'s modules.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const DB_MODULES = join(REPO_ROOT, 'packages/db/node_modules');
const DRIZZLE_KIT = join(DB_MODULES, '.bin/drizzle-kit');

const CONFIG = (schema: string) =>
  `export default { schema: '${schema}', out: './src/migrations', dialect: 'postgresql' };\n`;

const TABLE = (
  columns: string,
) => `import { pgTable, text } from 'drizzle-orm/pg-core';

export const member = pgTable('member', {
  id: text('id').primaryKey(),${columns}
});
`;

let packageDirectory: string;

function write(path: string, content: string) {
  mkdirSync(join(packageDirectory, path, '..'), { recursive: true });
  writeFileSync(join(packageDirectory, path), content);
}

function commitMigrations() {
  const result = Bun.spawnSync([DRIZZLE_KIT, 'generate'], {
    cwd: packageDirectory,
    stderr: 'pipe',
    stdout: 'pipe',
  });
  expect(result.exitCode).toBe(0);
}

/** The package's own files: the `node_modules` link, not what is behind it. */
function listFiles() {
  return readdirSync(packageDirectory, { recursive: true })
    .map(String)
    .filter((path) => !path.startsWith(`node_modules${sep}`))
    .sort();
}

function getFailures() {
  return getNoMigrationFailures({ drizzleKit: DRIZZLE_KIT, packageDirectory });
}

beforeEach(() => {
  packageDirectory = mkdtempSync(join(tmpdir(), 'no-migration-guard-'));
  symlinkSync(DB_MODULES, join(packageDirectory, 'node_modules'));
  write('drizzle.config.ts', CONFIG('./src/schema/**/*.ts'));
  write('src/schema/core/member.ts', TABLE(''));
  commitMigrations();
});

afterEach(() => {
  rmSync(packageDirectory, { force: true, recursive: true });
});

describe('no-migration guard', () => {
  it('passes when the schema matches the committed migrations', async () => {
    expect(await getFailures()).toEqual([]);
  });

  it('fails and names the migration when the schema changed', async () => {
    write('src/schema/core/member.ts', TABLE("\n  name: text('name'),"));

    const failures = await getFailures();

    expect(failures.join('\n')).toContain('0001_');
  });

  it('fails when the config misses tables in a schema subfolder', async () => {
    write('drizzle.config.ts', CONFIG('./src/schema'));

    expect(await getFailures()).not.toEqual([]);
  });

  it('leaves the package untouched', async () => {
    write('src/schema/core/member.ts', TABLE("\n  name: text('name'),"));
    const before = listFiles();

    await getFailures();

    expect(listFiles()).toEqual(before);
  });
});
