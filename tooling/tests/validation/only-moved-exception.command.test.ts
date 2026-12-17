import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

/**
 * ADR-0017's "only moved is not a touch" exception, through the four guards
 * that use it, each run as its real CLI in a scratch repository. It holds only
 * while the client-side sort baseline at the merge base is shrink-only (#1706).
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const VALIDATION = 'tooling/validation';
const SORT_BASELINE = `${VALIDATION}/list-order-sort-baseline.json`;
const IMPORT = "import { helper } from '@/old/helper';\n";
const MOVED_IMPORT = "import { helper } from '@/new/helper';\n";
// Long enough for git to see the moved file as a rename.
const BODY = '// the rest of the file, the same before and after\n'.repeat(5);

interface GuardCase {
  guard: string;
  baselinePath: string;
  /** A file the guard's baseline lists, with a finding it would have to clean. */
  path: string;
  movedPath: string;
  source: string;
  /** The baseline that lists the file at `path`. */
  listing: (path: string) => unknown;
}

const GUARDS: GuardCase[] = [
  {
    guard: 'test-placement-guard.ts',
    baselinePath: `${VALIDATION}/test-mirror-baseline.json`,
    path: 'apps/web/tests/old/stray.test.ts',
    movedPath: 'apps/web/tests/new/stray.test.ts',
    source: 'export const stray = helper;\n',
    listing: (path) => [path],
  },
  {
    guard: 'web-types-guard.ts',
    baselinePath: `${VALIDATION}/web-types-baseline.json`,
    path: 'apps/web/src/old/card.tsx',
    movedPath: 'apps/web/src/new/card.tsx',
    source:
      'interface CardProps {}\ninterface RowProps {}\nexport const card = helper;\n',
    listing: (path) => ({ [path]: 2 }),
  },
  {
    guard: 'list-order-guard.ts',
    baselinePath: SORT_BASELINE,
    path: 'apps/web/src/old/rows.ts',
    movedPath: 'apps/web/src/new/rows.ts',
    source: 'export const rows = helper.sort();\n',
    listing: (path) => ({ mode: 'clean-on-touch', files: { [path]: 1 } }),
  },
  {
    guard: 'english-identifiers-guard.ts',
    baselinePath: `${VALIDATION}/english-identifiers-baseline.json`,
    path: 'apps/web/src/old/home.ts',
    movedPath: 'apps/web/src/new/home.ts',
    source: 'export const agora = helper;\n',
    listing: (path) => ({ [path]: ['agora'] }),
  },
];

const sortBaselineIn = (mode: string) => {
  const path = 'apps/web/src/old/rows.ts';
  return JSON.stringify({ mode, files: { [path]: 1 } });
};

let repo: string;

const git = (...args: string[]) => {
  const { exitCode, stderr } = Bun.spawnSync(['git', ...args], { cwd: repo });
  if (exitCode !== 0) throw new Error(stderr.toString());
};

const write = (path: string, content: string) => {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), content);
};

const commit = (message: string) => {
  git('add', '-A');
  git('commit', '-q', '-m', message);
};

/** `sortBaseline` is the sort baseline file at the merge base; null leaves it out. */
function commitBase(sortBaseline: string | null) {
  for (const { baselinePath, listing, path, source } of GUARDS) {
    write(path, IMPORT + source + BODY);
    write(baselinePath, JSON.stringify(listing(path)));
  }
  if (sortBaseline === null) rmSync(join(repo, SORT_BASELINE));
  else write(SORT_BASELINE, sortBaseline);
  commit('chore: base');
  git('checkout', '-q', '-b', 'feature/x');
}

/** Moves each listed file, its import rewritten and its entry renamed. */
function commitMove() {
  for (const guardCase of GUARDS) {
    const { baselinePath, listing, movedPath, path, source } = guardCase;
    mkdirSync(dirname(join(repo, movedPath)), { recursive: true });
    renameSync(join(repo, path), join(repo, movedPath));
    write(movedPath, MOVED_IMPORT + source + BODY);
    write(baselinePath, JSON.stringify(listing(movedPath)));
  }
  commit('refactor: move');
}

/** Rewrites each listed file's import where it is. */
function commitImportPaths() {
  for (const { baselinePath, listing, path, source } of GUARDS) {
    write(path, MOVED_IMPORT + source + BODY);
    write(baselinePath, JSON.stringify(listing(path)));
  }
  commit('refactor: imports');
}

const runGuard = (guard: string) => {
  const { exitCode, stderr } = Bun.spawnSync(
    ['bun', `${VALIDATION}/${guard}`],
    { cwd: repo, env: { ...process.env, GITHUB_BASE_REF: undefined } },
  );
  return { exitCode, stderr: stderr.toString() };
};

beforeEach(() => {
  // The guards find their repository from their own real path.
  repo = realpathSync(mkdtempSync(join(tmpdir(), 'only-moved-')));
  cpSync(join(REPO_ROOT, VALIDATION), join(repo, VALIDATION), {
    recursive: true,
  });
  symlinkSync(join(REPO_ROOT, 'node_modules'), join(repo, 'node_modules'));
  write('.gitignore', 'node_modules\n');
  write('packages/i18n/messages/pt-BR.json', '{"home_now":"Agora"}');
  write('packages/i18n/messages/en.json', '{"home_now":"Now"}');
  write(`${VALIDATION}/english-identifiers-allowlist.json`, '{}');
  git('init', '-q', '-b', 'develop-modules');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
});

afterEach(() => {
  rmSync(repo, { force: true, recursive: true });
});

interface ListedChange {
  change: string;
  commitChange: () => void;
  /** Where the listed file sits after the change. */
  pathOf: 'path' | 'movedPath';
}

const CHANGES: ListedChange[] = [
  { change: 'moved', commitChange: commitMove, pathOf: 'movedPath' },
  { change: 'import path', commitChange: commitImportPaths, pathOf: 'path' },
];

describe.each(CHANGES)('a listed file with only a $change change', (change) => {
  const { commitChange, pathOf } = change;

  it('is not a touch while the merge base is shrink-only', () => {
    commitBase(sortBaselineIn('shrink-only'));
    commitChange();

    for (const { guard } of GUARDS) {
      expect({ guard, ...runGuard(guard) }).toEqual({
        guard,
        exitCode: 0,
        stderr: '',
      });
    }
  });

  it.each([
    {
      base: 'is clean-on-touch',
      sortBaseline: sortBaselineIn('clean-on-touch'),
    },
    { base: 'has no sort baseline', sortBaseline: null },
  ])('is a touch when the merge base $base', ({ sortBaseline }) => {
    commitBase(sortBaseline);
    commitChange();

    for (const guardCase of GUARDS) {
      const { exitCode, stderr } = runGuard(guardCase.guard);
      const touchedFailure = stderr
        .split('\n')
        .find((line) =>
          line.includes('in a baselined file this branch touches'),
        );
      expect(exitCode).toBe(1);
      expect(touchedFailure).toStartWith(`${guardCase[pathOf]}: `);
    }
  });

  it('is a touch when the sort baseline at the merge base cannot be read', () => {
    commitBase('{ "mode": "shrink-only"');
    commitChange();

    for (const { guard } of GUARDS) expect(runGuard(guard).exitCode).toBe(1);
  });
});
