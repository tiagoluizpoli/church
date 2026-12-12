import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { type Browser, type BrowserContext, chromium } from '@playwright/test';
import { SQL } from 'bun';
import { type LogEntry, parseBehaviourLog } from '@/behaviour-log';
import {
  type Capture,
  capture,
  compareScreens,
  newSideContext,
  signIn,
} from '@/capture';
import { comparisonServerUrl, databaseUrl } from '@/databases';
import { type Entities, fillRoute, resolveEntities } from '@/params';
import {
  type PlannedRoute,
  parseRouteTree,
  planRoutes,
  ROUTE_TREE,
} from '@/routes';
import { runJourney } from '@/run-journey';
import {
  type ScreensPersona,
  screensPersonas,
  seedPassword,
} from '@/screens-personas';
import { readSide, renderDay, type SideInfo } from '@/side';
import {
  type RouteResult,
  type ScreensUnit,
  unstableOf,
  type Viewport,
} from '@/unit';

/**
 * One unit (seam). On the screens lane: every route for one persona at one
 * viewport, rendered on both sides and compared.
 *
 *   bun comparison/src/run-unit.ts --lane screens --persona <key>
 *     --viewport <desktop|phone> --baseline <side.json> --branch <side.json>
 *     --out <dir> [--log <file>] [--routes <routeTree.gen.ts>]
 *     [--baseline-routes <routeTree.gen.ts>] [--keep]
 *
 * On the journeys lane: one harness journey (`src/run-journey.ts`).
 *
 *   bun comparison/src/run-unit.ts --lane journey --journey <leaf id>
 *     --baseline <side.json> --branch <side.json> --out <dir>
 *     [--pool-size <n>] [--keep]
 *
 * The behaviour log and both route trees default to the sides' worktrees.
 * Writes `<out>/unit.json`; PNGs only for routes that differ (all with --keep).
 */

export const BEHAVIOUR_LOG = 'docs/modules-behaviour-changes.md';

/** The branch's log; a side that predates it (the baseline itself) logs nothing. */
export function readLog(file: string): LogEntry[] {
  return existsSync(file) ? parseBehaviourLog(readFileSync(file, 'utf8')) : [];
}

function fileName(route: string): string {
  const name = route
    .replace(/^\//, '')
    .replaceAll('$', '')
    .replaceAll('/', '__');
  return `${name || 'root'}.png`;
}

interface SideSession {
  side: SideInfo;
  context: BrowserContext;
}

async function openSide(
  browser: Browser,
  side: SideInfo,
  persona: ScreensPersona,
  viewport: Viewport,
  entities: Entities,
): Promise<SideSession> {
  const context = await newSideContext(browser, viewport);
  if (persona.kind === 'signed-in') {
    await signIn({
      context,
      serverUrl: side.serverUrl,
      baseUrl: side.baseUrl,
      email: persona.email,
      password: seedPassword(side.worktree),
      churchId: persona.church ? (entities.churchId ?? null) : null,
    });
  }
  return { side, context };
}

async function captureOn(
  session: SideSession,
  route: string | null,
  entities: Entities,
  viewport: Viewport,
): Promise<{ url: string | null; capture?: Capture; error?: string }> {
  if (!route) return { url: null };
  let url: string;
  try {
    url = fillRoute(route, entities);
  } catch (error) {
    return { url: null, error: (error as Error).message };
  }
  try {
    return {
      url,
      capture: await capture(
        session.context,
        `${session.side.baseUrl}${url}`,
        viewport,
      ),
    };
  } catch (error) {
    return { url, error: (error as Error).message.split('\n')[0] };
  }
}

interface CompareRouteInput {
  planned: PlannedRoute;
  baseline: SideSession;
  branch: SideSession;
  entities: Entities;
  viewport: Viewport;
  out: string;
  keep: boolean;
}

async function compareRoute({
  planned,
  baseline,
  branch,
  entities,
  viewport,
  out,
  keep,
}: CompareRouteInput): Promise<RouteResult> {
  const [before, after] = await Promise.all([
    captureOn(baseline, planned.baseline, entities, viewport),
    captureOn(branch, planned.branch, entities, viewport),
  ]);
  const result = {
    route: planned.route,
    baselineUrl: before.url,
    branchUrl: after.url,
  };
  const name = fileName(planned.route);
  const write = (folder: string, image: Buffer) => {
    mkdirSync(path.join(out, folder), { recursive: true });
    writeFileSync(path.join(out, folder, name), image);
    return `${folder}/${name}`;
  };
  if (!planned.baseline || !planned.branch) {
    const only = before.capture ?? after.capture;
    return {
      ...result,
      status: 'missing',
      missingOn: planned.baseline ? 'branch' : 'baseline',
      ...(only
        ? {
            images: before.capture
              ? { baseline: write('baseline', only.image) }
              : { branch: write('branch', only.image) },
          }
        : {}),
    };
  }
  if (!before.capture || !after.capture) {
    return {
      ...result,
      status: 'missing',
      error: [before.error, after.error].filter(Boolean).join('; '),
    };
  }
  const comparison = compareScreens(before.capture.image, after.capture.image);
  const unstable = unstableOf(before.capture, after.capture);
  if (unstable.unstable) {
    console.warn(
      `run-unit ${planned.route}: never settled on ${unstable.unstable.join(' and ')}`,
    );
  }
  if (comparison.same && !keep) {
    return { ...result, status: 'same', ...unstable };
  }
  return {
    ...result,
    status: comparison.same ? 'same' : 'diff',
    ...unstable,
    images: {
      baseline: write('baseline', before.capture.image),
      branch: write('branch', after.capture.image),
      ...(comparison.diff ? { diff: write('diff', comparison.diff) } : {}),
    },
  };
}

export interface RunUnitInput {
  persona: string;
  viewport: Viewport;
  baseline: SideInfo;
  branch: SideInfo;
  out: string;
  log: LogEntry[];
  baselineRoutes: string[];
  branchRoutes: string[];
  keep?: boolean;
}

export async function runUnit(input: RunUnitInput): Promise<ScreensUnit> {
  const persona = screensPersonas().find(({ key }) => key === input.persona);
  if (!persona) throw new Error(`unknown persona "${input.persona}"`);
  if (persona.kind === 'pending') throw new Error(persona.reason);
  const sql = new SQL({
    url: databaseUrl({
      serverUrl: comparisonServerUrl(),
      database: input.baseline.database,
    }),
    max: 1,
  });
  const entities = await resolveEntities({
    sql,
    email: persona.kind === 'signed-in' ? persona.email : null,
    church: persona.kind === 'signed-in' ? persona.church : null,
  }).finally(() => sql.close());
  const plan = planRoutes({
    baselineRoutes: input.baselineRoutes,
    branchRoutes: input.branchRoutes,
    log: input.log,
  });
  mkdirSync(input.out, { recursive: true });
  const start = renderDay();
  const browser = await chromium.launch({ headless: true });
  const results: RouteResult[] = [];
  try {
    const open = (side: SideInfo) =>
      openSide(browser, side, persona, input.viewport, entities);
    const [baseline, branch] = await Promise.all([
      open(input.baseline),
      open(input.branch),
    ]);
    for (const planned of plan) {
      const result = await compareRoute({
        planned,
        baseline,
        branch,
        entities,
        viewport: input.viewport,
        out: input.out,
        keep: input.keep ?? false,
      });
      console.log(
        `run-unit ${input.persona}/${input.viewport} ${result.status} ${planned.route}`,
      );
      results.push(result);
    }
  } finally {
    await browser.close();
  }
  const unit: ScreensUnit = {
    lane: 'screens',
    persona: input.persona,
    viewport: input.viewport,
    results,
    renderedOn: { start, end: renderDay() },
  };
  writeFileSync(
    path.join(input.out, 'unit.json'),
    `${JSON.stringify(unit, null, 2)}\n`,
  );
  return unit;
}

async function journeyMain(
  values: Record<string, string | boolean | undefined>,
) {
  const poolSize = Number(values['pool-size'] ?? 1);
  if (
    typeof values.journey !== 'string' ||
    !Number.isInteger(poolSize) ||
    poolSize < 1 ||
    typeof values.baseline !== 'string' ||
    typeof values.branch !== 'string' ||
    typeof values.out !== 'string'
  ) {
    console.error(
      'usage: run-unit.ts --lane journey --journey <leaf id> --baseline <side.json> --branch <side.json> --out <dir> [--pool-size <n>] [--keep]',
    );
    process.exit(2);
  }
  const unit = await runJourney({
    id: values.journey,
    poolSize,
    baseline: readSide(values.baseline),
    branch: readSide(values.branch),
    out: path.resolve(values.out),
    keep: values.keep === true,
  });
  const counts = Object.groupBy(unit.steps, (step) => step.status);
  console.log(
    `run-unit journey ${unit.journey}: ${unit.steps.length}/${unit.stepCount} steps, ${counts.same?.length ?? 0} same, ${counts.diff?.length ?? 0} diff, ${counts.failed?.length ?? 0} failed`,
  );
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      lane: { type: 'string' },
      persona: { type: 'string' },
      viewport: { type: 'string' },
      journey: { type: 'string' },
      'pool-size': { type: 'string' },
      baseline: { type: 'string' },
      branch: { type: 'string' },
      out: { type: 'string' },
      log: { type: 'string' },
      routes: { type: 'string' },
      'baseline-routes': { type: 'string' },
      keep: { type: 'boolean' },
    },
  });
  if (values.lane === 'journey') {
    await journeyMain(values);
    process.exit(0);
  }
  const viewport = values.viewport;
  if (
    values.lane !== 'screens' ||
    !values.persona ||
    (viewport !== 'desktop' && viewport !== 'phone') ||
    !values.baseline ||
    !values.branch ||
    !values.out
  ) {
    console.error(
      'usage: run-unit.ts --lane screens --persona <key> --viewport <desktop|phone> --baseline <side.json> --branch <side.json> --out <dir>',
    );
    process.exit(2);
  }
  const baseline = readSide(values.baseline);
  const branch = readSide(values.branch);
  const tree = (file: string) => parseRouteTree(readFileSync(file, 'utf8'));
  const unit = await runUnit({
    persona: values.persona,
    viewport,
    baseline,
    branch,
    out: path.resolve(values.out),
    log: readLog(values.log ?? path.join(branch.worktree, BEHAVIOUR_LOG)),
    branchRoutes: tree(values.routes ?? path.join(branch.worktree, ROUTE_TREE)),
    baselineRoutes: tree(
      values['baseline-routes'] ?? path.join(baseline.worktree, ROUTE_TREE),
    ),
    keep: values.keep ?? false,
  });
  const counts = Object.groupBy(unit.results, (result) => result.status);
  console.log(
    `run-unit ${unit.persona}/${unit.viewport}: ${unit.results.length} routes, ${counts.same?.length ?? 0} same, ${counts.diff?.length ?? 0} diff, ${counts.missing?.length ?? 0} missing`,
  );
}
