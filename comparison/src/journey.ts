import { readdirSync } from 'node:fs';
import path from 'node:path';
import type { APIResponse, Page } from '@playwright/test';
import type { Side } from '@/baseline';
import type { Viewport } from '@/unit';

/**
 * Harness journeys (#1564): one typed script per inventory leaf marked
 * `coverage: harness`. The file's path is the leaf id:
 *
 *   comparison/journeys/<journey>/<rest of the leaf id>.ts
 *   e.g. leaf `sign-out.account-menu` → journeys/sign-out/account-menu.ts
 *
 * and it default-exports `defineJourney({ persona, steps })`. The runner
 * (`src/run-journey.ts`) runs every step on both sides, each on its own fresh
 * copy of the side's template database, and compares the screen after each.
 * Files starting with `_` are shared helpers, not journeys.
 */

export const JOURNEYS_DIR = path.join(import.meta.dir, '..', 'journeys');

/** What a step can use, for the side it runs on. */
export interface StepContext {
  page: Page;
  side: Side;
  /** Opens an app path (`/app/people?tab=x`) on this side's web app. */
  open(appPath: string): Promise<void>;
  /** Signs in as a persona over the API (as the journey's start does). */
  signIn(persona: string): Promise<void>;
  /**
   * An API path (`/api/v1/…`) on this side's journey server, for setup the
   * seed lacks through `page.request` (it carries the signed-in cookies).
   */
  apiUrl(apiPath: string): string;
  /**
   * Calls this side's API (`/api/v1/...`) as the signed-in persona, on the
   * journey's own server: for setup the seed lacks, on the fresh copy only.
   * Two forms: `api({ method, path, body })` throws unless the answer is 2xx
   * and returns its JSON; `api(path, init)` returns Playwright's response.
   */
  api(request: ApiRequest): Promise<Record<string, unknown>>;
  api(apiPath: string, init?: ApiInit): Promise<APIResponse>;
  /**
   * Reads this side's journey database (`$1` placeholders): only what the
   * app never shows, such as a password reset link's token. Build state
   * through the UI or `api`, never by writing here. The one exception is
   * `setUserName` (`app-calls.ts`): no route on the branch writes a User name.
   */
  query(text: string, values?: unknown[]): Promise<Record<string, unknown>[]>;
}

export interface ApiRequest {
  method: string;
  path: string;
  body?: unknown;
}

export interface ApiInit {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  data?: unknown;
}

export interface Step {
  /** Short, unique in the journey: the report names the step by it. */
  name: string;
  run(context: StepContext): Promise<void>;
}

export interface JourneyScript {
  /**
   * A key of `inventory/personas.yaml`. The journey starts signed in as it,
   * with its Active Church selected; `signed-out` starts signed out.
   */
  persona: string;
  /** Desktop unless the leaf is about the phone layout. */
  viewport?: Viewport;
  /**
   * Selectors masked in this journey's captures, besides `MASKS`: only for an
   * app ordering bug that is filed, citing the issue next to the mask, and only
   * the region that bug reorders. Remove the mask when the issue is fixed.
   */
  masks?: string[];
  steps: Step[];
}

/** A loaded journey: the script and the leaf id its file path names. */
export interface Journey extends JourneyScript {
  id: string;
  viewport: Viewport;
}

export function defineJourney(script: JourneyScript): JourneyScript {
  const names = new Set<string>();
  for (const { name } of script.steps) {
    if (names.has(name)) throw new Error(`step "${name}" appears twice`);
    names.add(name);
  }
  if (script.steps.length === 0) throw new Error('a journey needs steps');
  return script;
}

/** Opens an app path; the screen is captured once it settles. */
export function navigate(appPath: string, name = `open ${appPath}`): Step {
  return { name, run: (context) => context.open(appPath) };
}

/** Does something on the page: click, type, choose. */
export function act(name: string, run: Step['run']): Step {
  return { name, run };
}

/** Waits for something the next screen depends on (a toast to go, a list to load). */
export function wait(name: string, run: Step['run']): Step {
  return { name, run };
}

/** Signs in as another persona midway (the journey's own start needs no step). */
export function signInAs(persona: string): Step {
  return {
    name: `sign in as ${persona}`,
    run: (context) => context.signIn(persona),
  };
}

/** The file a leaf's journey lives in. */
export function journeyFileOf(id: string): string {
  const [folder, ...rest] = id.split('.');
  if (!folder || rest.length === 0) throw new Error(`not a leaf id: ${id}`);
  return path.join(JOURNEYS_DIR, folder, `${rest.join('.')}.ts`);
}

/** Every registered journey's leaf id, from file names alone (no import). */
export function listJourneyIds(dir = JOURNEYS_DIR): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .flatMap((folder) =>
      readdirSync(path.join(dir, folder.name))
        .filter((file) => file.endsWith('.ts') && !file.startsWith('_'))
        .map((file) => `${folder.name}.${file.replace(/\.ts$/, '')}`),
    )
    .sort();
}

export async function loadJourney(id: string): Promise<Journey> {
  const module = (await import(journeyFileOf(id))) as {
    default?: JourneyScript;
  };
  if (!module.default) {
    throw new Error(`${journeyFileOf(id)}: no default defineJourney(...)`);
  }
  return {
    ...module.default,
    id,
    viewport: module.default.viewport ?? 'desktop',
  };
}
