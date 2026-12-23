import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The Operator Action log is append-only (spec #1554, section 2): its
 * repository's one insert is the only statement that writes the table. No
 * database trigger backs it, so this scan does.
 */
const REPO_ROOT = join(__dirname, '../../../../../../..');
const REPOSITORY =
  'apps/server/src/modules/core/infrastructure/repositories/drizzle-operator-action.repository.ts';
const SCANNED = [
  'apps/server/src',
  'apps/server/seeds',
  'apps/server/tests',
  'packages/db/src',
  'tooling',
];
const SKIPPED = new Set(['node_modules', 'migrations', 'dist']);
const THIS_FILE = relative(REPO_ROOT, __filename);

const DRIZZLE_WRITE =
  /\.(insert|update|delete)\(\s*(?:[A-Za-z_$][\w$]*\.)?operatorAction\b/g;
// The table by its name, or by its drizzle object in a sql`…` template.
const SQL_WRITE =
  /\b(insert\s+into|update|delete\s+from|truncate(?:\s+table)?)\s+(?:only\s+)?(?:(?:"?public"?\.)?"?operator_action\b|\$\{\s*(?:[A-Za-z_$][\w$]*\.)?operatorAction\s*\})/gi;

interface WritesInInput {
  path: string;
  source: string;
}

/** Each write of the table in one file, but the repository's own insert. */
function writesIn({ path, source }: WritesInInput): string[] {
  const writes = [
    ...[...source.matchAll(DRIZZLE_WRITE)].map(([match, verb]) => ({
      match,
      verb,
    })),
    ...[...source.matchAll(SQL_WRITE)].map(([match]) => ({
      match,
      verb: 'sql',
    })),
  ];
  return writes
    .filter(({ verb }) => !(path === REPOSITORY && verb === 'insert'))
    .map(({ match }) => `${path}: ${match.replace(/\s+/g, ' ')}`);
}

interface SourceFile {
  path: string;
  source: string;
}

interface ListSourcesInput {
  directory: string;
}

function listSources({ directory }: ListSourcesInput): SourceFile[] {
  return readdirSync(join(REPO_ROOT, directory), { withFileTypes: true })
    .filter(({ name }) => !SKIPPED.has(name))
    .flatMap((entry) => {
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) return listSources({ directory: path });
      if (!/\.(ts|tsx|sql)$/.test(entry.name) || path === THIS_FILE) return [];
      return [{ path, source: readFileSync(join(REPO_ROOT, path), 'utf8') }];
    });
}

describe('the Operator Action log is append-only', () => {
  const sources = SCANNED.flatMap((directory) => listSources({ directory }));

  it("has no write of the table but its repository's one insert", () => {
    expect(sources.flatMap(writesIn)).toEqual([]);
    const repository = sources.find(({ path }) => path === REPOSITORY);
    expect(
      [...(repository?.source ?? '').matchAll(DRIZZLE_WRITE)].map(
        ([, verb]) => verb,
      ),
    ).toEqual(['insert']);
  });

  it.each([
    ['an update', 'await tx.update(operatorAction).set({ reason: "x" });'],
    ['a delete', 'await db.delete(schema.operatorAction);'],
    [
      'an insert elsewhere',
      'await tx\n  .insert(operatorAction)\n  .values(row);',
    ],
    ['an update in SQL', 'sql`UPDATE operator_action SET reason = 1`'],
    ['a delete in SQL', 'sql`delete from "public"."operator_action"`'],
    ['a truncate in SQL', 'sql`TRUNCATE operator_action`'],
    // Plain strings: each source holds the interpolation as text.
    [
      'an update by the table object',
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the source holds the interpolation as text
      'sql`update ${operatorAction} set reason = 1`',
    ],
    [
      'a delete by the table object',
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the source holds the interpolation as text
      'sql`delete from ${schema.operatorAction}`',
    ],
    [
      'an insert by the table object',
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the source holds the interpolation as text
      'sql`insert into ${operatorAction} (id) values (1)`',
    ],
    [
      'a truncate by the table object',
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the source holds the interpolation as text
      'sql`truncate table ${ operatorAction }`',
    ],
  ])('finds %s outside the repository', (_case, source) => {
    expect(
      writesIn({ path: 'apps/server/src/elsewhere.ts', source }),
    ).toHaveLength(1);
  });

  it('finds an update or delete inside the repository too', () => {
    const source = 'tx.update(operatorAction); tx.delete(operatorAction);';
    expect(writesIn({ path: REPOSITORY, source })).toHaveLength(2);
  });
});
