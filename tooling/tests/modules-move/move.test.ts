import { describe, expect, it } from 'bun:test';
import { planMoves, rewriteSpecifiers } from '../../modules-move/plan';

const SRC = 'apps/server/src';
const TESTS = 'apps/server/tests';
const FEATURES = 'apps/web/src/features';

interface PlanInput {
  /** Path → source. */
  files: Record<string, string>;
  owners: Record<string, string>;
}

const plan = ({ files, owners }: PlanInput) =>
  planMoves({
    files: Object.keys(files),
    ownerOf: (path) => owners[path],
    read: (path) => files[path] ?? '',
  });

describe('planMoves', () => {
  it('files a server file under its Module or shared, and leaves the wiring', () => {
    const { moves, failures } = plan({
      files: {
        [`${SRC}/domain/role.ts`]: '',
        [`${SRC}/domain/shift.ts`]: '',
        [`${SRC}/domain/list-cursor.ts`]: '',
        [`${SRC}/main/server.ts`]: '',
      },
      owners: {
        [`${SRC}/domain/role.ts`]: 'core',
        [`${SRC}/domain/shift.ts`]: 'scheduling',
        [`${SRC}/domain/list-cursor.ts`]: 'server-shared',
        [`${SRC}/main/server.ts`]: 'composition-root',
      },
    });

    expect(failures).toEqual([]);
    expect(Object.fromEntries(moves)).toEqual({
      [`${SRC}/domain/role.ts`]: `${SRC}/modules/core/domain/role.ts`,
      [`${SRC}/domain/shift.ts`]: `${SRC}/modules/scheduling/domain/shift.ts`,
      [`${SRC}/domain/list-cursor.ts`]: `${SRC}/shared/domain/list-cursor.ts`,
    });
  });

  it('files a web feature by its owner, with the volunteer screens inside Scheduling', () => {
    const { moves, failures } = plan({
      files: {
        [`${FEATURES}/people/people.tsx`]: '',
        [`${FEATURES}/scheduling/planning.css`]: '',
        [`${FEATURES}/scheduling/builder.tsx`]: '',
        [`${FEATURES}/volunteers/my-shifts.tsx`]: '',
      },
      owners: {
        [`${FEATURES}/people/people.tsx`]: 'web-people',
        [`${FEATURES}/scheduling/planning.css`]: 'web-calendar',
        [`${FEATURES}/scheduling/builder.tsx`]: 'web-scheduling',
        [`${FEATURES}/volunteers/my-shifts.tsx`]: 'web-scheduling',
      },
    });

    expect(failures).toEqual([]);
    expect(Object.fromEntries(moves)).toEqual({
      [`${FEATURES}/people/people.tsx`]: `${FEATURES}/core/people/people.tsx`,
      [`${FEATURES}/scheduling/planning.css`]: `${FEATURES}/core/calendar/planning.css`,
      [`${FEATURES}/volunteers/my-shifts.tsx`]: `${FEATURES}/scheduling/volunteers/my-shifts.tsx`,
    });
  });

  it('moves a mirrored test with its fixtures and recorded output, and no suite', () => {
    const { moves, failures } = plan({
      files: {
        [`${SRC}/domain/shift.ts`]: '',
        [`${TESTS}/domain/shift.golden.test.ts`]:
          "import { input } from './shift-input'; expect(1).toMatchFileSnapshot('./shift.golden.txt');",
        [`${TESTS}/domain/shift-input.ts`]:
          "readFileSync(new URL('./data/shift-facts.json', import.meta.url))",
        [`${TESTS}/domain/data/shift-facts.json`]: '{}',
        [`${TESTS}/domain/shift.golden.txt`]: '',
        [`${TESTS}/domain/__snapshots__/shift.golden.test.ts.snap`]: '',
        [`${TESTS}/http/shift.test.ts`]: '',
      },
      owners: { [`${SRC}/domain/shift.ts`]: 'scheduling' },
    });

    expect(failures).toEqual([]);
    const moved = [...moves.values()].filter((path) =>
      path.includes('/tests/'),
    );
    expect(moved.toSorted()).toEqual(
      [
        '__snapshots__/shift.golden.test.ts.snap',
        'data/shift-facts.json',
        'shift-input.ts',
        'shift.golden.test.ts',
        'shift.golden.txt',
      ].map((name) => `${TESTS}/modules/scheduling/domain/${name}`),
    );
  });

  it('fails on a file with no owner', () => {
    const { failures } = plan({
      files: { [`${SRC}/domain/stray.ts`]: '' },
      owners: {},
    });

    expect(failures).toEqual([`${SRC}/domain/stray.ts: no owner in the map`]);
  });

  it('fails when a moved file lands on a tracked one', () => {
    const { failures } = plan({
      files: {
        [`${FEATURES}/scheduling/volunteers/shift.tsx`]: '',
        [`${FEATURES}/volunteers/shift.tsx`]: '',
      },
      owners: {
        [`${FEATURES}/scheduling/volunteers/shift.tsx`]: 'web-scheduling',
        [`${FEATURES}/volunteers/shift.tsx`]: 'web-scheduling',
      },
    });

    expect(failures).toEqual([
      `${FEATURES}/scheduling/volunteers/shift.tsx: ${FEATURES}/volunteers/shift.tsx lands on it`,
    ]);
  });

  it('fails on a fixture its test leaves behind, or that two Modules pull apart', () => {
    const { failures } = plan({
      files: {
        [`${SRC}/domain/role.ts`]: '',
        [`${SRC}/domain/shift.ts`]: '',
        [`${TESTS}/domain/role.test.ts`]: "import { a } from './shared-input';",
        [`${TESTS}/domain/shift.test.ts`]:
          "import { a } from './shared-input';",
        [`${TESTS}/domain/shared-input.ts`]: '',
        [`${TESTS}/domain/orphan.golden.txt`]: '',
      },
      owners: {
        [`${SRC}/domain/role.ts`]: 'core',
        [`${SRC}/domain/shift.ts`]: 'scheduling',
      },
    });

    expect(failures).toEqual([
      `${TESTS}/domain/shared-input.ts: its tests move to different folders: ${TESTS}/modules/core/domain/shared-input.ts, ${TESTS}/modules/scheduling/domain/shared-input.ts`,
      `${TESTS}/domain/orphan.golden.txt: left behind in a folder that moved away`,
    ]);
  });
});

const MOVES = new Map([
  [`${SRC}/domain/shift.ts`, `${SRC}/modules/scheduling/domain/shift.ts`],
  [`${SRC}/domain/place.ts`, `${SRC}/modules/scheduling/domain/place.ts`],
  [`${SRC}/domain/role.ts`, `${SRC}/modules/core/domain/role.ts`],
  [
    `${TESTS}/domain/shift.test.ts`,
    `${TESTS}/modules/scheduling/domain/shift.test.ts`,
  ],
]);
const FILES = new Set([...MOVES.keys(), 'packages/db/src/migrations/1.sql']);

const rewrite = (path: string, source: string) =>
  rewriteSpecifiers({ path, source, files: FILES, moves: MOVES });

describe('rewriteSpecifiers', () => {
  it('rewrites aliases, dynamic imports, import types and mocks', () => {
    const { source, failures } = rewrite(
      `${SRC}/main/server.ts`,
      `import { role } from '@/domain/role';
const load = () => import('@/domain/shift');
type Shift = typeof import('../domain/shift');
vi.mock('@/domain/role', () => ({}));
export const untouched = 'domain/role';
`,
    );

    expect(failures).toEqual([]);
    expect(source).toBe(
      `import { role } from '@/modules/core/domain/role';
const load = () => import('@/modules/scheduling/domain/shift');
type Shift = typeof import('@/modules/scheduling/domain/shift');
vi.mock('@/modules/core/domain/role', () => ({}));
export const untouched = 'domain/role';
`,
    );
  });

  it('keeps a relative import that moved along, and aliases one that did not', () => {
    const { source } = rewrite(
      `${SRC}/domain/shift.ts`,
      "import './place';\nimport './role';\n",
    );

    expect(source).toBe(
      "import './place';\nimport '@/modules/core/domain/role';\n",
    );
  });

  it('keeps a file read by path relative, and reports a path it cannot follow', () => {
    const { source, byHand } = rewrite(
      `${TESTS}/domain/shift.test.ts`,
      `new URL('../../../../packages/db/src/migrations/1.sql', import.meta.url);
resolve(import.meta.dirname, '../..');
`,
    );

    expect(source).toContain(
      "'../../../../../../packages/db/src/migrations/1.sql'",
    );
    expect(byHand).toEqual([`${TESTS}/domain/shift.test.ts:2: '../..'`]);
  });

  it('fails on an import that names no tracked file', () => {
    const { failures } = rewrite(
      `${SRC}/main/server.ts`,
      "import { gone } from '@/domain/gone';\n",
    );

    expect(failures).toEqual([
      `${SRC}/main/server.ts:1: '@/domain/gone' names no tracked file`,
    ]);
  });
});
