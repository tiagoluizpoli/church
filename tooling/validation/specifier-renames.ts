import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getFileAtRef } from './constitution-version-guard';

const REPO_ROOT = resolve(import.meta.dir, '../..');
export const SORT_BASELINE_PATH =
  'tooling/validation/list-order-sort-baseline.json';

// A quoted module specifier: from '…', import '…', import('…'), require('…'),
// vi.mock/doMock/importActual('…').
const SPECIFIER_PATTERN =
  /(\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|\bvi\.(?:mock|doMock|importActual)(?:<.*?>)?\s*\(\s*)(['"])[^'"\n]+\2/g;
const IMPORT_STATEMENT_PATTERN = /^(?:import|export).*from'#'$|^import'#'$/;

export interface SpecifierRenameInput {
  before: string;
  after: string;
}

/** Statements with every specifier blanked and whitespace dropped; import
 * statements sorted apart, since the formatter reorders them. */
function shape(source: string): string[] {
  const statements = source
    .replace(SPECIFIER_PATTERN, "$1'#'")
    .replace(/\s+/g, '')
    // A wrapped import gains a trailing comma.
    .replace(/,}/g, '}')
    .split(';');
  const imports = statements.filter((s) => IMPORT_STATEMENT_PATTERN.test(s));
  const rest = statements.filter((s) => !IMPORT_STATEMENT_PATTERN.test(s));
  return [...imports.toSorted(), '', ...rest];
}

/**
 * Whether `after` differs from `before` only in module specifiers, and in how
 * the formatter orders and wraps the imports: the edit a package move or
 * rename makes in each importer.
 */
export function isSpecifierRenameOnly({
  before,
  after,
}: SpecifierRenameInput): boolean {
  const a = shape(before);
  const b = shape(after);
  return a.length === b.length && a.every((statement, i) => statement === b[i]);
}

function git({ args }: { args: string[] }): string[] {
  return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
}

/**
 * Whether "only moved is not a touch" holds (ADR-0017): only while the sort
 * baseline at the merge base is shrink-only. A missing or unreadable one is
 * off, so the exception ended with the change that flipped the mode (#1706).
 */
function isExceptionOn({ mergeBase }: { mergeBase: string }): boolean {
  const content = getFileAtRef({ path: SORT_BASELINE_PATH, ref: mergeBase });
  try {
    return JSON.parse(content ?? 'null')?.mode === 'shrink-only';
  } catch {
    return false;
  }
}

/**
 * Files the branch changed only by renaming module specifiers, as
 * current path → path at the merge base; empty once the exception is off. Such
 * an edit is not a touch for the test-placement, web-types, client-side sort
 * and English-names ratchets.
 */
export function readSpecifierRenames({
  baseRef,
}: {
  baseRef: string;
}): Map<string, string> {
  const renames = new Map<string, string>();
  const [mergeBase] = git({ args: ['merge-base', baseRef, 'HEAD'] });
  if (!mergeBase || !isExceptionOn({ mergeBase })) return renames;
  for (const line of git({
    args: ['diff', '-M', '--name-status', mergeBase],
  })) {
    const [status = '', oldPath = '', newPath = oldPath] = line.split('\t');
    if (!/^[MR]/.test(status) || !existsSync(resolve(REPO_ROOT, newPath))) {
      continue;
    }
    const before = getFileAtRef({ path: oldPath, ref: mergeBase });
    const after = readFileSync(resolve(REPO_ROOT, newPath), 'utf8');
    if (before !== null && isSpecifierRenameOnly({ before, after })) {
      renames.set(newPath, oldPath);
    }
  }
  return renames;
}

export interface RenameInput {
  renames: Map<string, string>;
}

/** Touched paths, less those changed only by specifier renames. */
export function withoutSpecifierRenames({
  touched,
  renames,
}: RenameInput & { touched: Set<string> }): Set<string> {
  return new Set([...touched].filter((path) => !renames.has(path)));
}

/** A merge-base baseline keyed by today's paths: an entry whose file moved
 * with only specifier renames counts as kept, not added. */
export function followRenames<T>({
  baseline,
  renames,
}: RenameInput & { baseline: Record<string, T> }): Record<string, T> {
  const followed = { ...baseline };
  for (const [path, oldPath] of renames) {
    const entry = baseline[oldPath];
    if (entry !== undefined) followed[path] = entry;
  }
  return followed;
}
