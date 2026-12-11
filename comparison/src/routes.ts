import type { LogEntry } from '@/behaviour-log';

/**
 * The route list comes from each side's own route tree
 * (`apps/web/src/routeTree.gen.ts`): the `FileRoutesByTo` interface names every
 * path a link can reach, with index routes folded into their parent's path and
 * pathless layouts left out. Paths keep the tree's `$param` segments.
 */
export function parseRouteTree(source: string): string[] {
  const block = /export interface FileRoutesByTo \{([^}]*)\}/.exec(source);
  if (!block) {
    throw new Error('route tree: no FileRoutesByTo interface');
  }
  return [...(block[1] as string).matchAll(/^\s*'([^']+)':/gm)].map(
    (match) => match[1] as string,
  );
}

/** One screen to compare: the path rendered on each side, null when that side has none. */
export interface PlannedRoute {
  /** The key path: the branch's path, or the baseline's for a route the branch lacks. */
  route: string;
  baseline: string | null;
  branch: string | null;
}

export interface PlanRoutesInput {
  baselineRoutes: string[];
  branchRoutes: string[];
  log: LogEntry[];
}

/**
 * Pairs the branch's routes with the baseline's: the same path on both sides,
 * or the old path of a logged `move:` on the baseline. Branch routes come first
 * in branch order, then the baseline routes nothing on the branch paired.
 */
export function planRoutes({
  baselineRoutes,
  branchRoutes,
  log,
}: PlanRoutesInput): PlannedRoute[] {
  const baseline = new Set(baselineRoutes);
  const movedFrom = new Map<string, string>();
  for (const entry of log) {
    for (const key of entry.keys) {
      if (key.kind === 'move' && baseline.has(key.from)) {
        movedFrom.set(key.to, key.from);
      }
    }
  }
  const paired = new Set<string>();
  const planned = branchRoutes.map((route): PlannedRoute => {
    const counterpart = baseline.has(route) ? route : movedFrom.get(route);
    if (counterpart) {
      paired.add(counterpart);
    }
    return { route, baseline: counterpart ?? null, branch: route };
  });
  const baselineOnly = baselineRoutes
    .filter((route) => !paired.has(route))
    .map((route): PlannedRoute => ({ route, baseline: route, branch: null }));
  return [...planned, ...baselineOnly];
}
