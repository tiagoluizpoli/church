import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { resolveBase } from './base-commit';
import { getFileAtRef } from './constitution-version-guard';
import { readApplicationSourceFiles, type SourceFile } from './source-files';
import {
  followRenames,
  readSpecifierRenames,
  withoutSpecifierRenames,
} from './specifier-renames';

const REPO_ROOT = resolve(import.meta.dir, '../..');
export const BASELINE_PATH = 'tooling/validation/web-types-baseline.json';

// Web source files; type files, declarations and generated code are exempt.
const CHECKED_PATH_PATTERN = /^apps\/web\/src\/.*\.tsx?$/;
const EXEMPT_PATH_PATTERN =
  /\.types\.ts$|\.d\.ts$|routeTree\.gen\.ts$|^apps\/web\/src\/infrastructure\/api\//;

/** How many types a web file may declare before they need their own file. */
const MAX_TYPES = 1;

export type WebTypesBaseline = Record<string, number>;

export interface CountWebTypesInput {
  files: SourceFile[];
}

export interface CheckWebTypesInput {
  /** Type declarations per checked file, from {@link countWebTypes}. */
  counts: Map<string, number>;
  baseline: WebTypesBaseline;
  /** The baseline at the merge base; null when it did not exist there. */
  baseBaseline: WebTypesBaseline | null;
  /** Paths the branch changed, committed or not. */
  touched: Set<string>;
}

function typeCount({ path, source }: SourceFile): number {
  const sourceFile = ts.createSourceFile(
    path,
    source,
    ts.ScriptTarget.ESNext,
    true,
  );
  let count = 0;
  const visit = (node: ts.Node) => {
    if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
      count += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return count;
}

export function countWebTypes({ files }: CountWebTypesInput) {
  const counts = new Map<string, number>();
  for (const file of files) {
    if (
      CHECKED_PATH_PATTERN.test(file.path) &&
      !EXEMPT_PATH_PATTERN.test(file.path)
    ) {
      counts.set(file.path, typeCount(file));
    }
  }
  return counts;
}

/**
 * The frontend rule "several types that serve one file get their own file",
 * as a ratchet: files listed in the baseline may keep their old count until a
 * branch touches them, then they must be clean. The baseline only shrinks.
 */
export function checkWebTypes({
  counts,
  baseline,
  baseBaseline,
  touched,
}: CheckWebTypesInput): string[] {
  const failures: string[] = [];
  const sorted = [...counts].toSorted(([a], [b]) => a.localeCompare(b));
  for (const [path, count] of sorted) {
    if (count <= MAX_TYPES) continue;
    const allowed = baseline[path];
    if (allowed === undefined) {
      failures.push(
        `${path}: ${count} types; move them to a sibling .types.ts`,
      );
    } else if (touched.has(path)) {
      failures.push(
        `${path}: ${count} types in a baselined file this branch touches; move them to a sibling .types.ts and drop it from ${BASELINE_PATH}`,
      );
    } else if (count > allowed) {
      failures.push(
        `${path}: ${count} types, above its baseline of ${allowed}; move them to a sibling .types.ts`,
      );
    }
  }
  for (const [path, allowed] of Object.entries(baseline).toSorted(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const count = counts.get(path);
    if (count === undefined || count <= MAX_TYPES) {
      failures.push(
        `${BASELINE_PATH}: ${path} is clean or gone; remove its entry`,
      );
    } else if (baseBaseline && (baseBaseline[path] ?? 0) < allowed) {
      failures.push(
        `${BASELINE_PATH}: ${path} was added or raised; the baseline only shrinks`,
      );
    }
  }
  return failures;
}

interface GitInput {
  args: string[];
}

interface BaseRefInput {
  baseRef: string;
}

function git({ args }: GitInput): string[] {
  return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
}

export function readTouched({ baseRef }: BaseRefInput): Set<string> {
  return new Set([
    ...git({ args: ['diff', '--name-only', `${baseRef}...HEAD`] }),
    ...git({ args: ['diff', '--name-only'] }),
    ...git({ args: ['diff', '--cached', '--name-only'] }),
    ...git({ args: ['ls-files', '--others', '--exclude-standard'] }),
  ]);
}

interface BaseBaselineInput extends BaseRefInput {
  path: string;
}

/** A baseline file as it was at the merge base; null when it did not exist. */
export function readBaseBaseline<T>({
  baseRef,
  path,
}: BaseBaselineInput): T | null {
  const [mergeBase] = git({ args: ['merge-base', baseRef, 'HEAD'] });
  const content = mergeBase ? getFileAtRef({ path, ref: mergeBase }) : null;
  return content ? (JSON.parse(content) as T) : null;
}

if (import.meta.main) {
  let baseRef: string;
  try {
    // The shared base order (#1273); a missing base fails closed (#1233).
    baseRef = resolveBase({ cwd: REPO_ROOT });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
  const baselineFile = resolve(REPO_ROOT, BASELINE_PATH);
  // ADR-0017's Modules exception: a specifier-only rename is not a touch.
  const renames = readSpecifierRenames({ baseRef });
  const baseBaseline = readBaseBaseline<WebTypesBaseline>({
    baseRef,
    path: BASELINE_PATH,
  });
  const failures = checkWebTypes({
    counts: countWebTypes({ files: readApplicationSourceFiles() }),
    baseline: existsSync(baselineFile)
      ? (JSON.parse(readFileSync(baselineFile, 'utf8')) as WebTypesBaseline)
      : {},
    baseBaseline:
      baseBaseline && followRenames({ baseline: baseBaseline, renames }),
    touched: withoutSpecifierRenames({
      touched: readTouched({ baseRef }),
      renames,
    }),
  });
  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}
