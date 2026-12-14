import { readFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { resolveBase } from './base-commit';
import { readApplicationSourceFiles, type SourceFile } from './source-files';
import {
  readSpecifierRenames,
  withoutSpecifierRenames,
} from './specifier-renames';
import { readBaseBaseline, readTouched } from './web-types-guard';

const REPO_ROOT = resolve(import.meta.dir, '../..');

export const TEST_MIRROR_BASELINE_PATH =
  'tooling/validation/test-mirror-baseline.json';

/** The baseline under `root`; a missing file throws, so the guard fails closed. */
export function readTestMirrorBaseline(root: string): string[] {
  return JSON.parse(
    readFileSync(resolve(root, TEST_MIRROR_BASELINE_PATH), 'utf8'),
  ) as string[];
}

// Playwright `.spec.ts` and contract `.contract-spec.ts` files are not checked.
const MIRRORED_TEST_PATTERN =
  /^((?:apps|packages|libs)\/[^/]+)\/tests\/(.*?)([^/]+)\.test\.[cm]?[jt]sx?$/;
const MIRROR_SOURCE_PATTERN =
  /^((?:apps|packages|libs)\/[^/]+)\/src\/(.*?)([^/]+)\.tsx?$/;

/** Top folders under a project's `tests/` that hold suites, not mirrors. */
export const TEST_SUITE_FOLDERS = [
  'behavior',
  'contract',
  'e2e',
  'http',
  'integration',
  'seeds',
  'tenancy',
];

export interface CheckTestMirrorInput {
  /** Every application file path, sources and tests. */
  paths: string[];
  baseline: string[];
  /** The baseline at the merge base; null when it did not exist there. */
  baseBaseline: string[] | null;
  /** Paths the branch changed, committed or not. */
  touched: Set<string>;
}

interface MisplacedTest {
  path: string;
  reason: string;
}

function findMisplacedTests({ paths }: { paths: string[] }): MisplacedTest[] {
  // `<project>/<name>` → the source files of that name in the project.
  const sources = new Map<string, { path: string; dir: string }[]>();
  for (const path of paths) {
    const [, project, dir = '', name] = path.match(MIRROR_SOURCE_PATTERN) ?? [];
    if (!project || !name) continue;
    const key = `${project}/${name}`;
    sources.set(key, [...(sources.get(key) ?? []), { path, dir }]);
  }
  return paths.toSorted().flatMap((path) => {
    const [, project, dir = '', stem = ''] =
      path.match(MIRRORED_TEST_PATTERN) ?? [];
    if (!project || TEST_SUITE_FOLDERS.includes(dir.split('/')[0] ?? '')) {
      return [];
    }
    // `<name>.test.ts` or `<name>.<kind>.test.ts`.
    const named = [stem, stem.replace(/\.[^.]+$/, '')].flatMap(
      (name) => sources.get(`${project}/${name}`) ?? [],
    );
    if (named.length > 0) {
      if (named.some((source) => source.dir === dir)) return [];
      const [first] = named.toSorted((a, b) => a.path.localeCompare(b.path));
      return [
        {
          path,
          reason: `named after ${first?.path}; move it to ${project}/tests/${first?.dir}`,
        },
      ];
    }
    return [
      {
        path,
        reason: `named after no source file; name it after one, or move it into a suites folder (${TEST_SUITE_FOLDERS.join(', ')})`,
      },
    ];
  });
}

/**
 * Tests mirror `src` (ADR-0017 baseline): a test named after a source file
 * sits at its mirrored path, and any other test sits in a suites folder.
 * Listed files pass until a branch touches them; the baseline only shrinks.
 */
export function checkTestMirror({
  paths,
  baseline,
  baseBaseline,
  touched,
}: CheckTestMirrorInput): string[] {
  const misplaced = findMisplacedTests({ paths });
  const listed = new Set(baseline);
  const failures: string[] = [];
  for (const { path, reason } of misplaced) {
    if (!listed.has(path)) {
      failures.push(`${path}: ${reason}`);
    } else if (touched.has(path)) {
      failures.push(
        `${path}: ${reason}, in a baselined file this branch touches, and drop it from ${TEST_MIRROR_BASELINE_PATH}`,
      );
    }
  }
  const misplacedPaths = new Set(misplaced.map(({ path }) => path));
  for (const path of baseline.toSorted()) {
    if (!misplacedPaths.has(path)) {
      failures.push(
        `${TEST_MIRROR_BASELINE_PATH}: ${path} is placed or gone; remove its entry`,
      );
    } else if (baseBaseline && !baseBaseline.includes(path)) {
      failures.push(
        `${TEST_MIRROR_BASELINE_PATH}: ${path} was added; the baseline only shrinks`,
      );
    }
  }
  return failures;
}

const TEST_NAME_PATTERN = /\.(test|spec|contract-spec)\.[cm]?[jt]sx?$/;
const TEST_FOLDER_PATTERN =
  /\/(__tests__|test-support|__mocks__|contract-tests)\//;

// Covers: from '…', import '…', import('…'), vi.mock/doMock/importActual('…').
const MODULE_SPECIFIER_PATTERN =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\bvi\.(?:mock|doMock|importActual)(?:<.*?>)?\s*\(\s*)(['"])([^'"\n]+)\1/g;
const TEST_LIBRARY_PATTERN = /^(vitest|@testing-library\/.+|msw(\/.+)?)$/;

export function getTestPlacementFailures({
  files,
}: {
  files: SourceFile[];
}): string[] {
  return files.flatMap(({ path, source }) => {
    const failures: string[] = [];
    if (path.includes('/src/')) {
      if (TEST_NAME_PATTERN.test(path) || TEST_FOLDER_PATTERN.test(path)) {
        failures.push(
          `${path}: test file under src/: move it to the project's tests/ folder`,
        );
      }
      for (const [, , specifier] of source.matchAll(MODULE_SPECIFIER_PATTERN)) {
        if (specifier && TEST_LIBRARY_PATTERN.test(specifier)) {
          failures.push(
            `${path}: imports ${specifier} under src/: test code belongs in the project's tests/ folder`,
          );
        }
      }
    }
    const app = path.match(/^(?:apps|packages|libs)\/[^/]+(?=\/tests\/)/)?.[0];
    if (app) {
      for (const [, , specifier] of source.matchAll(MODULE_SPECIFIER_PATTERN)) {
        const target = posix.join(posix.dirname(path), specifier ?? '');
        if (specifier?.startsWith('../') && target.startsWith(`${app}/`)) {
          failures.push(
            `${path}: '${specifier}' climbs with ../: import it as @/…, @/tests/… or @/seeds/…`,
          );
        }
      }
    }
    return failures;
  });
}

if (import.meta.main) {
  let baseRef: string;
  let baseline: string[];
  try {
    // The shared base order (#1273); a missing base fails closed (#1233).
    baseRef = resolveBase({ cwd: REPO_ROOT });
    baseline = readTestMirrorBaseline(REPO_ROOT);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
  const files = readApplicationSourceFiles();
  // ADR-0017's Modules exception: a specifier-only rename is not a touch.
  const renames = readSpecifierRenames({ baseRef });
  const baseBaseline = readBaseBaseline<string[]>({
    baseRef,
    path: TEST_MIRROR_BASELINE_PATH,
  });
  const failures = [
    ...getTestPlacementFailures({ files }),
    ...checkTestMirror({
      paths: files.map(({ path }) => path),
      baseline,
      baseBaseline: baseBaseline && [
        ...baseBaseline,
        ...[...renames].flatMap(([path, oldPath]) =>
          baseBaseline.includes(oldPath) ? [path] : [],
        ),
      ],
      touched: withoutSpecifierRenames({
        touched: readTouched({ baseRef }),
        renames,
      }),
    }),
  ];

  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}
