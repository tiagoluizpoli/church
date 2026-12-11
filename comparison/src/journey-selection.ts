import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { INVENTORY_DIR } from '@/coverage';
import { type Inventory, listLeaves, loadInventory } from '@/inventory';
import { listJourneyIds } from '@/journey';
import { parseRouteFiles, ROUTE_TREE } from '@/routes';

/**
 * Which journeys a run takes (#1564). Full mode: every registered journey.
 * Affected mode, on a child PR: only the journeys whose screens or server code
 * the PR touched, chosen with `validate:affected`'s own planner
 * (`classifyChanges` of `tooling/validation/affected-plan.ts`, loaded from
 * the branch's checkout, so its JOURNEY_MAP is the branch's):
 *
 * - The PR's changed paths go through the planner, as the daily gate does.
 *   A production change the planner cannot map (it falls back to the critical
 *   smoke set) selects every journey: nothing narrower is safe.
 * - A journey's screens are its inventory journey's `routes`, as files of the
 *   baseline's and the branch's route trees. Its specs are those the planner
 *   maps those files to, plus the specs its inventory journey's E2E leaves name.
 * - A journey runs when the PR changed one of its screen files, or when the
 *   planner maps a changed path to one of its specs (server code reaches a
 *   journey through the spec its JOURNEY_MAP entry selects).
 *
 * `Journey-Impact: none` trailers are not read: proving a refactor changed
 * nothing is what the harness is for.
 */

/** The part of `classifyChanges` the selection uses. */
export type Classify = (input: {
  changedPaths: string[];
  deletedPaths?: string[];
  dailyGate?: boolean;
}) => {
  journeySelectionReasons: {
    changedPath: string | null;
    detail: string;
    specPath: string;
  }[];
  missingJourneyMappings: string[];
};

export interface JourneyScreens {
  id: string;
  /** Repository paths of the journey's route files, with their extension. */
  screenFiles: string[];
  /** Specs (relative to apps/web) the inventory journey's E2E leaves name. */
  e2eSpecs: string[];
}

export interface Changes {
  changedPaths: string[];
  deletedPaths: string[];
}

export interface Selected {
  id: string;
  reasons: string[];
}

export interface Selection {
  mode: 'full' | 'affected' | 'explicit';
  selected: Selected[];
  /** Why every journey runs in affected mode, when it does. */
  fallback?: string;
}

/** The specs the planner maps paths to through JOURNEY_MAP, with the path that mapped. */
function mappedSpecs(
  classify: Classify,
  changes: Changes,
): Map<string, string[]> {
  const plan = classify({ ...changes, dailyGate: true });
  const specs = new Map<string, string[]>();
  for (const {
    changedPath,
    detail,
    specPath,
  } of plan.journeySelectionReasons) {
    if (!changedPath || !detail.startsWith('mapped:')) continue;
    specs.set(specPath, [...(specs.get(specPath) ?? []), changedPath]);
  }
  return specs;
}

export function selectAffected({
  journeys,
  changes,
  classify,
}: {
  journeys: JourneyScreens[];
  changes: Changes;
  classify: Classify;
}): Selection {
  const plan = classify({ ...changes, dailyGate: true });
  if (plan.missingJourneyMappings.length > 0) {
    const paths = [...plan.missingJourneyMappings].sort();
    return {
      mode: 'affected',
      fallback: `no journey mapping for ${paths.join(', ')}`,
      selected: journeys.map(({ id }) => ({
        id,
        reasons: ['unmapped change'],
      })),
    };
  }
  const touched = mappedSpecs(classify, changes);
  const changed = new Set([...changes.changedPaths, ...changes.deletedPaths]);
  const selected: Selected[] = [];
  for (const journey of journeys) {
    const reasons = journey.screenFiles
      .filter((file) => changed.has(file))
      .map((file) => `screen ${file}`);
    const specs = new Set([
      ...journey.e2eSpecs,
      ...mappedSpecs(classify, {
        changedPaths: journey.screenFiles,
        deletedPaths: [],
      }).keys(),
    ]);
    for (const spec of [...specs].sort()) {
      for (const path of touched.get(spec) ?? []) {
        reasons.push(`${path} → ${spec}`);
      }
    }
    if (reasons.length > 0) selected.push({ id: journey.id, reasons });
  }
  return { mode: 'affected', selected };
}

export function selectAll(ids: string[]): Selection {
  return {
    mode: 'full',
    selected: ids.map((id) => ({ id, reasons: ['full run'] })),
  };
}

/** Route files to repository paths that exist in the worktree. */
export function resolveRouteFile(input: {
  worktree: string;
  file: string;
}): string | undefined {
  return ['.tsx', '.ts', '/index.tsx', '/index.ts']
    .map((extension) => `${input.file}${extension}`)
    .find((candidate) => existsSync(path.join(input.worktree, candidate)));
}

export interface ScreensInput {
  ids: string[];
  inventory: Inventory;
  /** The worktrees whose route trees name the screens: the baseline's and the branch's. */
  worktrees: string[];
}

/** Every registered journey's screens and E2E specs. */
export function journeyScreens({
  ids,
  inventory,
  worktrees,
}: ScreensInput): JourneyScreens[] {
  const trees = worktrees.map((worktree) => ({
    worktree,
    files: parseRouteFiles(
      readFileSync(path.join(worktree, ROUTE_TREE), 'utf8'),
    ),
  }));
  return ids.map((id) => {
    const name = id.split('.')[0];
    const journey = inventory.journeys.find((entry) => entry.journey === name);
    if (!journey)
      throw new Error(`journey ${id}: no inventory journey "${name}"`);
    const screenFiles = new Set<string>();
    for (const route of journey.routes ?? []) {
      for (const { worktree, files } of trees) {
        const file = files.get(route);
        const resolved = file && resolveRouteFile({ worktree, file });
        if (resolved) screenFiles.add(resolved);
      }
    }
    const e2eSpecs = listLeaves(journey).flatMap(({ leaf }) =>
      typeof leaf.coverage === 'object' ? [leaf.coverage.spec] : [],
    );
    return {
      id,
      screenFiles: [...screenFiles].sort(),
      e2eSpecs: [...new Set(e2eSpecs)].sort(),
    };
  });
}

/** `git diff --no-renames base...commit`: a move is a delete and an add. */
export function changesBetween(input: {
  base: string;
  commit: string;
  cwd?: string;
}): Changes {
  const result = spawnSync(
    'git',
    [
      'diff',
      '--name-status',
      '--no-renames',
      `${input.base}...${input.commit}`,
    ],
    { cwd: input.cwd, encoding: 'utf8' },
  );
  if (result.status !== 0) {
    throw new Error(
      `git diff ${input.base}...${input.commit}: ${result.stderr.trim()}`,
    );
  }
  const rows = result.stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split('\t') as [string, string]);
  return {
    changedPaths: rows.map(([, file]) => file),
    deletedPaths: rows
      .filter(([status]) => status === 'D')
      .map(([, file]) => file),
  };
}

const PLANNER = 'tooling/validation/affected-plan.ts';

/** The branch's own planner; this checkout's when the branch has none. */
export async function loadClassify(worktree: string): Promise<Classify> {
  const own = path.join(worktree, PLANNER);
  const file = existsSync(own)
    ? own
    : path.join(import.meta.dir, '..', '..', PLANNER);
  const module = (await import(file)) as { classifyChanges?: Classify };
  if (!module.classifyChanges) throw new Error(`${file}: no classifyChanges`);
  return module.classifyChanges;
}

export interface PlanJourneysInput {
  /** Explicit leaf ids (`--journey`); otherwise full, or affected when `base` is set. */
  ids?: string[];
  base?: string;
  commit: string;
  baselineWorktree: string;
  branchWorktree: string;
}

export async function planJourneys(
  input: PlanJourneysInput,
): Promise<Selection> {
  const registered = listJourneyIds();
  if (input.ids?.length) {
    const unknown = input.ids.filter((id) => !registered.includes(id));
    if (unknown.length > 0)
      throw new Error(`no journey file for ${unknown.join(', ')}`);
    return {
      mode: 'explicit',
      selected: input.ids.map((id) => ({ id, reasons: ['asked for'] })),
    };
  }
  if (!input.base) return selectAll(registered);
  return selectAffected({
    journeys: journeyScreens({
      ids: registered,
      inventory: loadInventory(INVENTORY_DIR),
      worktrees: [input.baselineWorktree, input.branchWorktree],
    }),
    changes: changesBetween({ base: input.base, commit: input.commit }),
    classify: await loadClassify(input.branchWorktree),
  });
}
