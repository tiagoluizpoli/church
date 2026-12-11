import path from 'node:path';
import { describe, expect, test } from 'bun:test';
import { INVENTORY_DIR } from '@/coverage';
import { loadInventory } from '@/inventory';
import {
  type Classify,
  type JourneyScreens,
  journeyScreens,
  loadClassify,
  selectAffected,
  selectAll,
} from '@/journey-selection';

const PEOPLE_SPEC = 'tests/people/people-journey.spec.ts';
const MINISTRY_SPEC = 'tests/ministries/ministry-journey.spec.ts';

/** A planner with a two-entry JOURNEY_MAP; anything else in apps/ is unmapped. */
const classify: Classify = ({ changedPaths, deletedPaths = [] }) => {
  const map: Record<string, string> = {
    'apps/web/src/routes/app/people': PEOPLE_SPEC,
    'apps/server/src/people/': PEOPLE_SPEC,
    'apps/web/src/routes/app/ministries': MINISTRY_SPEC,
  };
  const journeySelectionReasons: ReturnType<Classify>['journeySelectionReasons'] =
    [];
  const missingJourneyMappings: string[] = [];
  for (const changedPath of changedPaths) {
    const prefix = Object.keys(map).find((p) => changedPath.startsWith(p));
    if (prefix) {
      journeySelectionReasons.push({
        changedPath,
        detail: `mapped:${prefix}`,
        specPath: map[prefix] as string,
      });
    } else if (
      changedPath.startsWith('apps/') &&
      !deletedPaths.includes(changedPath)
    ) {
      missingJourneyMappings.push(changedPath);
      journeySelectionReasons.push({
        changedPath: null,
        detail: 'critical-smoke-fallback',
        specPath: 'tests/smoke.spec.ts',
      });
    }
  }
  return { journeySelectionReasons, missingJourneyMappings };
};

const journeys: JourneyScreens[] = [
  {
    id: 'browse-people.admin.all',
    screenFiles: ['apps/web/src/routes/app/people/index.tsx'],
    e2eSpecs: [],
  },
  {
    id: 'create-ministry.created',
    screenFiles: ['apps/web/src/routes/app/ministries/index.tsx'],
    e2eSpecs: [],
  },
  {
    id: 'sign-out.no-access',
    screenFiles: [],
    e2eSpecs: [PEOPLE_SPEC],
  },
];

function affected(changedPaths: string[], deletedPaths: string[] = []) {
  return selectAffected({
    journeys,
    changes: { changedPaths, deletedPaths },
    classify,
  });
}

describe('selectAffected', () => {
  test('a change to a journey screen selects that journey only', () => {
    const selection = affected([
      'apps/web/src/routes/app/ministries/index.tsx',
    ]);
    expect(selection.selected).toEqual([
      {
        id: 'create-ministry.created',
        reasons: [
          'screen apps/web/src/routes/app/ministries/index.tsx',
          `apps/web/src/routes/app/ministries/index.tsx → ${MINISTRY_SPEC}`,
        ],
      },
    ]);
    expect(selection.fallback).toBeUndefined();
  });

  test('server code reaches the journeys whose specs its JOURNEY_MAP entry selects', () => {
    const selection = affected(['apps/server/src/people/service.ts']);
    expect(selection.selected.map(({ id }) => id)).toEqual([
      'browse-people.admin.all',
      'sign-out.no-access',
    ]);
    expect(selection.selected[1]?.reasons).toEqual([
      `apps/server/src/people/service.ts → ${PEOPLE_SPEC}`,
    ]);
  });

  test('a deleted screen file (a move) still selects its journey', () => {
    const selection = affected(
      ['apps/web/src/routes/app/people/index.tsx'],
      ['apps/web/src/routes/app/people/index.tsx'],
    );
    expect(selection.selected.map(({ id }) => id)).toContain(
      'browse-people.admin.all',
    );
  });

  test('changes outside the app select no journey', () => {
    expect(affected(['docs/notes.md', 'README.md']).selected).toEqual([]);
  });

  test('an unmapped production change selects every journey and says why', () => {
    const selection = affected(['apps/server/src/new-thing.ts']);
    expect(selection.fallback).toBe(
      'no journey mapping for apps/server/src/new-thing.ts',
    );
    expect(selection.selected).toHaveLength(journeys.length);
  });
});

describe('selectAll', () => {
  test('the full mode runs every journey', () => {
    expect(selectAll(['a.b', 'c.d'])).toEqual({
      mode: 'full',
      selected: [
        { id: 'a.b', reasons: ['full run'] },
        { id: 'c.d', reasons: ['full run'] },
      ],
    });
  });
});

describe('with the repository planner and route tree', () => {
  const repo = path.resolve(import.meta.dir, '..', '..');
  const screens = journeyScreens({
    ids: ['browse-people.admin.ministry', 'create-ministry.created'],
    inventory: loadInventory(INVENTORY_DIR),
    worktrees: [repo],
  });

  test("a journey's screens are its inventory routes' files", () => {
    expect(screens[0]?.screenFiles).toEqual([
      'apps/web/src/routes/app/_active-church/people/index.tsx',
    ]);
    expect(screens[0]?.e2eSpecs).toContain(PEOPLE_SPEC);
  });

  test('validate:affected’s own planner picks People for a People component change', async () => {
    // No planner in this worktree: the harness's own copy is used.
    const real = await loadClassify(path.join(repo, 'no-such-worktree'));
    const selection = selectAffected({
      journeys: screens,
      changes: {
        changedPaths: [
          'apps/web/src/features/people/components/people-directory-page.tsx',
        ],
        deletedPaths: [],
      },
      classify: real,
    });
    expect(selection.selected.map(({ id }) => id)).toEqual([
      'browse-people.admin.ministry',
    ]);
  });
});
