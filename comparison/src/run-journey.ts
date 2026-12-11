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
  signIn,
} from '@/capture';
import {
  copyDatabase,
  databaseName,
  databaseUrl,
  dropDatabase,
  sharedServerUrl,
  withAdmin,
} from '@/databases';
import { type Journey, loadJourney, type StepContext } from '@/journey';
import { startServer, stopSide, waitUntilAnswers } from '@/prepare-side';
import { screensPersonas, seedPassword } from '@/screens-personas';
import { renderDay, type SideInfo } from '@/side';
import type { JourneyUnit, StepResult } from '@/unit';

/**
 * One journeys-lane unit (#1564): a harness journey run on both sides and
 * compared after every step.
 *
 *   bun comparison/src/run-unit.ts --lane journey --journey <leaf id>
 *     --index <n> --baseline <side.json> --branch <side.json> --out <dir> [--keep]
 *
 * Each side gets a fresh copy of its run's template database
 * (`comparison_<run>_<side>_journey_<n>`) and its own API server on a free
 * port of the side's API host, started from the side's worktree. The browser
 * keeps talking to the side's usual API origin; its requests are sent on to
 * the journey's port, so pages, origins and cookies are the screens lane's
 * own. Steps run in lockstep: each step on both sides, then both screens are
 * captured and compared. A step that throws stops the journey. Servers and
 * databases go when the unit ends, also on SIGTERM.
 */

/** A step's actions fail fast: a missing button should not take a minute. */
const ACTION_TIMEOUT_MS = 15_000;
const NAVIGATION_TIMEOUT_MS = 60_000;
const COPY_ATTEMPTS = 3;
const COPY_RETRY_MS = 2_000;

interface JourneySide {
  info: SideInfo;
  database: string;
  /** The API origin the browser uses (from the build) and the journey's own. */
  apiOrigin: string;
  journeyOrigin: string;
  serverPid?: number;
  context?: BrowserContext;
  page?: Page;
}

async function freePort(): Promise<number> {
  const server = Bun.serve({ port: 0, fetch: () => new Response() });
  const { port } = server;
  await server.stop(true);
  if (!port) throw new Error('no free port');
  return port;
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

async function copyJourneyDatabase(input: {
  serverUrl: string;
  template: string;
  name: string;
}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await withAdmin({
        serverUrl: input.serverUrl,
        run: (sql) =>
          copyDatabase({ sql, template: input.template, name: input.name }),
      });
      return;
    } catch (error) {
      // Another journey's copy of the same template may hold it a moment.
      if (attempt >= COPY_ATTEMPTS) throw error;
      await Bun.sleep(COPY_RETRY_MS);
    }
  }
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
  /** Unique in the run: names the journey's databases. */
  index: number;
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
  const serverUrl = sharedServerUrl();
  mkdirSync(input.out, { recursive: true });
  const sides: Record<Side, JourneySide> = {
    baseline: sideOf(input.baseline, input.index),
    branch: sideOf(input.branch, input.index),
  };
  let browser: Browser | undefined;
  const cleanup = async () => {
    await browser?.close().catch(() => {});
    for (const side of Object.values(sides)) {
      if (side.serverPid) stopSide({ ...side.info, pids: [side.serverPid] });
    }
    await withAdmin({
      serverUrl,
      run: async (sql) => {
        for (const side of Object.values(sides)) {
          await dropDatabase({ sql, name: side.database });
        }
      },
    });
  };
  const interrupted = async () => {
    await cleanup().catch(() => {});
    process.exit(130);
  };
  process.once('SIGTERM', interrupted);
  process.once('SIGINT', interrupted);
  try {
    await Promise.all(
      SIDES.map(async (name) => {
        const side = sides[name];
        const template = databaseName({
          run: side.info.run,
          side: name,
          purpose: 'template',
        });
        await copyJourneyDatabase({ serverUrl, template, name: side.database });
        const port = await freePort();
        side.journeyOrigin = journeyOrigin({
          serverUrl: side.info.serverUrl,
          port,
        });
        side.serverPid = startServer({
          worktree: side.info.worktree,
          log: path.join(input.out, `${name}-server.log`),
          databaseUrl: databaseUrl({ serverUrl, database: side.database }),
          port,
          captureEmail: true,
        });
        await waitUntilAnswers(`http://127.0.0.1:${port}/api/auth/get-session`);
      }),
    );
    browser = await chromium.launch({ headless: true });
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

function sideOf(info: SideInfo, index: number): JourneySide {
  return {
    info,
    database: databaseName({
      run: info.run,
      side: info.side,
      purpose: { journey: index },
    }),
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
      serverUrl: sharedServerUrl(),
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
    open: async (appPath) => {
      await page.goto(`${side.info.baseUrl}${appPath}`, { waitUntil: 'load' });
    },
    signIn: (persona) => signInPersona({ context, side, persona }),
    api: (request) =>
      callApi({
        context,
        origin: side.journeyOrigin,
        baseUrl: side.info.baseUrl,
        ...request,
      }),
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
    url: databaseUrl({ serverUrl: sharedServerUrl(), database: side.database }),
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
    if (!before.stable || !after.stable) {
      console.warn(`run-journey ${journey.id} ${index}: never settled`);
    }
    const comparison = compareScreens(before.image, after.image);
    const status = comparison.same ? 'same' : 'diff';
    console.log(`run-journey ${journey.id} ${index} ${status} ${step.name}`);
    if (comparison.same && !keep) {
      results.push({ ...base, status });
      continue;
    }
    results.push({
      ...base,
      status,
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
