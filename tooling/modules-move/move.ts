import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Glob } from 'bun';
import {
  BOUNDARY_MAP_PATH,
  type BoundaryMap,
} from '../validation/boundary-guard';
import { planMoves, rewriteSpecifiers } from './plan';

/**
 * Moves every file into its Module folder (#1705, step 5 of #1534). The
 * boundary map decides each new path.
 *
 *   bun tooling/modules-move/move.ts            the whole move, on a clean tree
 *   … --plan                                    print it, change nothing
 *   … --renames-only                            stop before the imports
 *   … --from <ref>                              the unmoved tree (default HEAD),
 *                                               once the renames are committed
 */

const REPO_ROOT = resolve(import.meta.dir, '../..');
const REWRITTEN_PATTERN = /^apps\/(?:server|web)\/.*\.tsx?$/;
const MAX_GIT_OUTPUT = 64 * 1024 * 1024;

const git = (args: string[]) =>
  execFileSync('git', args, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: MAX_GIT_OUTPUT,
  });

const absolute = (path: string) => resolve(REPO_ROOT, path);

function failOn(failures: string[]) {
  if (failures.length === 0) return;
  console.error(failures.join('\n'));
  process.exit(1);
}

function printPlan(moves: Map<string, string>) {
  // `apps/<app>/<src|tests>/` and the three folders below it.
  const COUNTED_DEPTH = 6;
  const counts = new Map<string, number>();
  for (const path of moves.values()) {
    const folder = dirname(path).split('/').slice(0, COUNTED_DEPTH).join('/');
    counts.set(folder, (counts.get(folder) ?? 0) + 1);
  }
  for (const [folder, count] of [...counts].toSorted()) {
    console.log(`${String(count).padStart(5)}  ${folder}`);
  }
  console.log(`${String(moves.size).padStart(5)}  files move`);
}

const { values: options } = parseArgs({
  options: {
    from: { type: 'string', default: 'HEAD' },
    plan: { type: 'boolean', default: false },
    'renames-only': { type: 'boolean', default: false },
  },
});
const { from: ref, plan: planOnly, 'renames-only': renamesOnly } = options;

const files = git(['ls-tree', '-r', '-z', '--name-only', ref])
  .split('\0')
  .filter(Boolean);
const { entries } = JSON.parse(
  git(['show', `${ref}:${BOUNDARY_MAP_PATH}`]),
) as BoundaryMap;
const owners = Object.entries(entries).map(([pattern, owner]) => ({
  glob: new Glob(pattern),
  owner,
}));
const { moves, failures } = planMoves({
  files,
  ownerOf: (path) => owners.find(({ glob }) => glob.match(path))?.owner,
  read: (path) => git(['show', `${ref}:${path}`]),
});
failOn(failures);
printPlan(moves);
if (planOnly) process.exit(0);

if (git(['status', '--porcelain']) !== '') {
  failOn(['The working tree has changes: commit or remove them first']);
}
for (const [path, newPath] of moves) {
  if (!existsSync(absolute(path))) continue;
  mkdirSync(dirname(absolute(newPath)), { recursive: true });
  renameSync(absolute(path), absolute(newPath));
}
if (renamesOnly) process.exit(0);

const tracked = new Set(files);
const unresolved: string[] = [];
const byHand: string[] = [];
const rewrites = new Map<string, string>();
for (const path of files.filter((file) => REWRITTEN_PATTERN.test(file))) {
  const newPath = moves.get(path) ?? path;
  const source = readFileSync(absolute(newPath), 'utf8');
  const rewrite = rewriteSpecifiers({ path, source, files: tracked, moves });
  unresolved.push(...rewrite.failures);
  byHand.push(...rewrite.byHand);
  if (rewrite.source !== source) rewrites.set(newPath, rewrite.source);
}
failOn(unresolved);
for (const [path, source] of rewrites) writeFileSync(absolute(path), source);
// What pre-commit runs on the same files: import order and line width change.
execFileSync(
  'bun',
  [
    'run',
    'lint:fix:files',
    '--',
    '--diagnostic-level=warn',
    ...rewrites.keys(),
  ],
  { cwd: REPO_ROOT, stdio: 'inherit' },
);
console.log(`${rewrites.size} files had paths rewritten`);
if (byHand.length > 0) {
  console.log(`Relative paths to fix by hand:\n${byHand.join('\n')}`);
}
