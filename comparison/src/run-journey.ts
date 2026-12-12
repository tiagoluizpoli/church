import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  type Browser,
  type BrowserContext,
  chromium,
  type Page,
} from '@playwright/test';
import { SQL } from 'bun';
import type { Side } from '@/baseline';
import {
  type Capture,
  captureSettled,
  compareScreens,
  newSideContext,
  openPage,
  signIn,
} from '@/capture';
import { comparisonServerUrl, databaseUrl } from '@/databases';
import {
  type ApiInit,
  type ApiRequest,
  type Journey,
  loadJourney,
  type StepContext,
} from '@/journey';
import { claimSlot, ensureBrowser, poolDir, warmServer } from '@/pool';
import { screensPersonas, seedPassword } from '@/screens-personas';
import { renderDay, type SideInfo } from '@/side';
import { type JourneyUnit, type StepResult, unstableOf } from '@/unit';

/**
 * One journeys-lane unit (#1564): a harness journey run on both sides and
 * compared after every step.
 *
 *   bun comparison/src/run-unit.ts --lane journey --journey <leaf id>
 *     --baseline <side.json> --branch <side.json> --out <dir>
 *     [--pool-size <n>] [--keep]
 *
 * The journey claims a slot of this machine's warm pool (`src/pool.ts`): per
 * side, an API server on a free port of the side's API host, started from the
 * side's worktree and kept across journeys, on a database just copied from
 * the side's template; and the pool's browser. The browser keeps talking to
 * the side's usual API origin; its requests are sent on to the slot's port,
 * so pages, origins and cookies are the screens lane's own. Steps run in
 * lockstep: each step on both sides, then both screens are captured and
 * compared. A step that throws stops the journey. The slot is freed when the
 * unit ends, also when it is killed.
 */

/** A step's actions fail fast: a missing button should not take a minute. */
const ACTION_TIMEOUT_MS = 15_000;
const NAVIGATION_TIMEOUT_MS = 60_000;

interface JourneySide {
  info: SideInfo;
  database: string;
  /** The API origin the browser uses (from the build) and the journey's own. */
  apiOrigin: string;
  journeyOrigin: string;
  context?: BrowserContext;
  page?: Page;
}

/** The side's API origin on another port: same host, so its cookies apply. */
export function journeyOrigin({
  serverUrl,
  port,
}: {
  serverUrl: string;
  port: number;
}): string {
  const url = new URL(serverUrl);
  url.port = String(port);
  return url.origin;
}

/** The request's URL with the side's API origin swapped for the journey's. */
export function rerouted({
  url,
  from,
  to,
}: {
  url: string;
  from: string;
  to: string;
}): string {
  return url.startsWith(from) ? `${to}${url.slice(from.length)}` : url;
}

const SIDES = ['baseline', 'branch'] as const;

function fileName(step: Pick<StepResult, 'index' | 'name'>) {
  const slug = step.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${String(step.index).padStart(2, '0')}-${slug || 'step'}.png`;
}

function pathOf(page: Page | undefined): string | null {
  if (!page) return null;
  const url = new URL(page.url());
  return url.protocol.startsWith('http')
    ? `${url.pathname}${url.search}`
    : null;
}

function firstLine(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).split(
    '\n',
  )[0] as string;
}

export interface RunJourneyInput {
  id: string;
  /** Most journeys this machine runs at once: its pool's slots. */
  poolSize: number;
  baseline: SideInfo;
  branch: SideInfo;
  out: string;
  keep?: boolean;
}

export async function runJourney(input: RunJourneyInput): Promise<JourneyUnit> {
  const journey = await loadJourney(input.id);
  const persona = screensPersonas().find(({ key }) => key === journey.persona);
  if (!persona)
    throw new Error(`${journey.id}: unknown persona "${journey.persona}"`);
  if (persona.kind === 'pending') throw new Error(persona.reason);
  mkdirSync(input.out, { recursive: true });
  const dir = poolDir({ run: input.baseline.run });
  mkdirSync(dir, { recursive: true });
  const sides: Record<Side, JourneySide> = {
    baseline: sideOf(input.baseline),
    branch: sideOf(input.branch),
  };
  const { slot, release } = claimSlot({ dir, size: input.poolSize });
  let browser: Browser | undefined;
  const cleanup = async () => {
    // Disconnects: the pool's browser stays, this journey's contexts go.
    await browser?.close().catch(() => {});
    release();
  };
  const interrupted = async () => {
    await cleanup().catch(() => {});
    process.exit(130);
  };
  process.once('SIGTERM', interrupted);
  process.once('SIGINT', interrupted);
  try {
    const [wsEndpoint] = await Promise.all([
      ensureBrowser({ dir }),
      ...SIDES.map(async (role) => {
        const side = sides[role];
        const warm = await warmServer({ dir, slot, role, info: side.info });
        side.database = warm.database;
        side.journeyOrigin = journeyOrigin({
          serverUrl: side.info.serverUrl,
          port: warm.port,
        });
      }),
    ]);
    browser = await chromium.connect(wsEndpoint);
    const start = renderDay();
    for (const name of SIDES) {
      await openJourneySide({
        browser,
        side: sides[name],
        sideName: name,
        journey,
      });
    }
    const steps = await runSteps({
      journey,
      sides,
      out: input.out,
      keep: input.keep ?? false,
    });
    const unit: JourneyUnit = {
      lane: 'journey',
      journey: journey.id,
      persona: journey.persona,
      viewport: journey.viewport,
      steps,
      stepCount: journey.steps.length,
      renderedOn: { start, end: renderDay() },
    };
    writeFileSync(
      path.join(input.out, 'unit.json'),
      `${JSON.stringify(unit, null, 2)}\n`,
    );
    return unit;
  } finally {
    process.off('SIGTERM', interrupted);
    process.off('SIGINT', interrupted);
    await cleanup();
  }
}

function sideOf(info: SideInfo): JourneySide {
  return {
    info,
    database: '',
    apiOrigin: new URL(info.serverUrl).origin,
    journeyOrigin: '',
  };
}

async function signInPersona(input: {
  context: BrowserContext;
  side: JourneySide;
  persona: string;
}) {
  const persona = screensPersonas().find(({ key }) => key === input.persona);
  if (!persona) throw new Error(`unknown persona "${input.persona}"`);
  if (persona.kind === 'pending') throw new Error(persona.reason);
  if (persona.kind === 'signed-out') return;
  const churchId = persona.church
    ? await activeChurchId({ side: input.side, slug: persona.church })
    : null;
  await signIn({
    context: input.context,
    // Straight to the journey's server; the cookie is the API host's, any port.
    serverUrl: input.side.journeyOrigin,
    baseUrl: input.side.info.baseUrl,
    email: persona.email,
    password: seedPassword(input.side.info.worktree),
    churchId,
  });
}

async function activeChurchId(input: { side: JourneySide; slug: string }) {
  const sql = new SQL({
    url: databaseUrl({
      serverUrl: comparisonServerUrl(),
      database: input.side.database,
    }),
    max: 1,
  });
  try {
    const rows: { id: string }[] =
      await sql`select id from organization where slug = ${input.slug}`;
    const id = rows[0]?.id;
    if (!id)
      throw new Error(`no Church "${input.slug}" in ${input.side.database}`);
    return id;
  } finally {
    await sql.close();
  }
}

async function openJourneySide(input: {
  browser: Browser;
  side: JourneySide;
  sideName: Side;
  journey: Journey;
}) {
  const { side } = input;
  const context = await newSideContext(input.browser, input.journey.viewport);
  context.setDefaultTimeout(ACTION_TIMEOUT_MS);
  context.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);
  await context.route(
    (url) => url.origin === side.apiOrigin,
    (route) =>
      route.continue({
        url: rerouted({
          url: route.request().url(),
          from: side.apiOrigin,
          to: side.journeyOrigin,
        }),
      }),
  );
  await signInPersona({ context, side, persona: input.journey.persona });
  side.context = context;
  side.page = await context.newPage();
}

function stepContext(side: JourneySide, sideName: Side): StepContext {
  const page = side.page as Page;
  const context = side.context as BrowserContext;
  return {
    page,
    side: sideName,
    open: (appPath) => openPage(page, `${side.info.baseUrl}${appPath}`),
    signIn: (persona) => signInPersona({ context, side, persona }),
    apiUrl: (apiPath) => `${side.journeyOrigin}${apiPath}`,
    api: ((request: ApiRequest | string, init: ApiInit = {}) =>
      typeof request === 'string'
        ? context.request.fetch(`${side.journeyOrigin}${request}`, {
            method: init.method ?? 'GET',
            data: init.data,
            headers: { Origin: side.info.baseUrl },
          })
        : callApi({
            context,
            origin: side.journeyOrigin,
            baseUrl: side.info.baseUrl,
            ...request,
          })) as StepContext['api'],
    query: (text, values = []) => queryJourneyDatabase(side, text, values),
  };
}

/** An API call with the page's cookies, straight to the journey's server. */
export async function callApi(input: {
  context: BrowserContext;
  origin: string;
  baseUrl: string;
  method: string;
  path: string;
  body?: unknown;
}): Promise<Record<string, unknown>> {
  const response = await input.context.request.fetch(
    `${input.origin}${input.path}`,
    {
      method: input.method,
      headers: { Origin: input.baseUrl },
      ...(input.body === undefined ? {} : { data: input.body }),
    },
  );
  const text = await response.text();
  if (!response.ok()) {
    throw new Error(
      `${input.method} ${input.path}: ${response.status()} ${text.slice(0, 300)}`,
    );
  }
  return text ? JSON.parse(text) : {};
}

async function queryJourneyDatabase(
  side: JourneySide,
  text: string,
  values: unknown[],
): Promise<Record<string, unknown>[]> {
  const sql = new SQL({
    url: databaseUrl({
      serverUrl: comparisonServerUrl(),
      database: side.database,
    }),
    max: 1,
  });
  try {
    return await sql.unsafe(text, values);
  } finally {
    await sql.close();
  }
}

interface RunStepsInput {
  journey: Journey;
  sides: Record<Side, JourneySide>;
  out: string;
  keep: boolean;
}

async function runSteps({ journey, sides, out, keep }: RunStepsInput) {
  const results: StepResult[] = [];
  const write = (folder: string, name: string, image: Buffer) => {
    mkdirSync(path.join(out, folder), { recursive: true });
    writeFileSync(path.join(out, folder, name), image);
    return `${folder}/${name}`;
  };
  for (const [offset, step] of journey.steps.entries()) {
    const index = offset + 1;
    const ran = await Promise.allSettled(
      SIDES.map((name) => step.run(stepContext(sides[name], name))),
    );
    const captures = await Promise.allSettled(
      SIDES.map((name) =>
        captureSettled({
          page: sides[name].page as Page,
          viewport: journey.viewport,
          journeyStep: true,
          masks: journey.masks,
        }),
      ),
    );
    const [before, after] = captures.map((settled) =>
      settled.status === 'fulfilled' ? settled.value : undefined,
    ) as [Capture | undefined, Capture | undefined];
    const base = {
      index,
      name: step.name,
      baselineUrl: pathOf(sides.baseline.page),
      branchUrl: pathOf(sides.branch.page),
    };
    const name = fileName(base);
    const failedOn = SIDES.filter(
      (_, at) =>
        ran[at]?.status === 'rejected' || captures[at]?.status === 'rejected',
    );
    if (!before || !after || failedOn.length > 0) {
      const errors = SIDES.flatMap((side, at) =>
        [ran[at], captures[at]].flatMap((settled) =>
          settled?.status === 'rejected'
            ? [`${side}: ${firstLine(settled.reason)}`]
            : [],
        ),
      );
      results.push({
        ...base,
        status: 'failed',
        failedOn,
        error: errors.join('; '),
        images: {
          ...(before
            ? { baseline: write('baseline', name, before.image) }
            : {}),
          ...(after ? { branch: write('branch', name, after.image) } : {}),
        },
      });
      console.log(`run-journey ${journey.id} ${index} failed ${step.name}`);
      break;
    }
    const unstable = unstableOf(before, after);
    if (unstable.unstable) {
      console.warn(`run-journey ${journey.id} ${index}: never settled`);
    }
    const comparison = compareScreens(before.image, after.image);
    const status = comparison.same ? 'same' : 'diff';
    console.log(`run-journey ${journey.id} ${index} ${status} ${step.name}`);
    if (comparison.same && !keep) {
      results.push({ ...base, status, ...unstable });
      continue;
    }
    results.push({
      ...base,
      status,
      ...unstable,
      images: {
        baseline: write('baseline', name, before.image),
        branch: write('branch', name, after.image),
        ...(comparison.diff
          ? { diff: write('diff', name, comparison.diff) }
          : {}),
      },
    });
  }
  return results;
}
