import { mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { devTarget } from '../perf/browser';
import {
  parseScreenshotArgs,
  readSeedPassword,
  resolvePersonaEmail,
  type ScreenshotArgs,
} from './persona-screenshot-args';

/**
 * `bun run screenshot -- --persona helena`: signs a seeded persona in to an
 * already running dev web app and saves PNGs (docs/agents/frontend.md). It
 * never starts a server.
 */

const BASE_URL_ENV = 'CHURCH_SCREENSHOT_BASE_URL';
const SEED_DIR = 'apps/server/seeds/blueprints';
const THEME_STORAGE_KEY = 'vite-ui-theme';
const NAVIGATION_TIMEOUT_MS = 20_000;

interface PageInput {
  page: Page;
}

interface ShotInput extends PageInput {
  args: ScreenshotArgs;
  file: string;
}

function readSeedSources(): string[] {
  return readdirSync(SEED_DIR, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts'))
    .map((name) => readFileSync(join(SEED_DIR, name), 'utf8'));
}

function resolveBaseUrl(input: { args: ScreenshotArgs }): string {
  const explicit = input.args.baseUrl ?? process.env[BASE_URL_ENV];
  if (explicit) return explicit;
  try {
    return devTarget({ cwd: process.cwd() }).webOrigin;
  } catch (error) {
    throw new Error(
      `No dev URL for this worktree (${(error as Error).message}). Pass --base-url or set ${BASE_URL_ENV}, e.g. the owner's running server.`,
    );
  }
}

async function settle(input: PageInput): Promise<void> {
  await input.page.waitForLoadState('networkidle');
  // Strings: tooling compiles without the DOM lib. Endless spinners are skipped.
  await input.page.evaluate('document.fonts.ready');
  await input.page.evaluate(
    `Promise.all(document.getAnimations()
      .filter((a) => a.effect?.getTiming().iterations !== Infinity)
      .map((a) => a.finished.catch(() => undefined)))`,
  );
}

async function shoot(input: ShotInput): Promise<void> {
  await input.page.screenshot({
    path: input.file,
    fullPage: input.args.fullPage,
  });
  console.log(input.file);
}

async function main(): Promise<void> {
  const args = parseScreenshotArgs({ argv: process.argv.slice(2) });
  const email = resolvePersonaEmail({
    persona: args.persona,
    seedSources: readSeedSources(),
  });
  const password = readSeedPassword({
    source: readFileSync(join(SEED_DIR, 'credentials.ts'), 'utf8'),
  });
  const baseUrl = resolveBaseUrl({ args });
  const out = args.out ?? mkdtempSync(join(tmpdir(), 'church-screenshot-'));
  mkdirSync(out, { recursive: true });
  const tag = `${email.split('@')[0]}-${args.theme}`;

  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: args.width, height: args.height },
      colorScheme: args.theme,
    });
    context.setDefaultTimeout(NAVIGATION_TIMEOUT_MS);
    await context.addInitScript(
      ({ key, theme }) => localStorage.setItem(key, theme),
      { key: THEME_STORAGE_KEY, theme: args.theme },
    );
    const page = await context.newPage();

    await page.goto(new URL('/login', baseUrl).href);
    await page.getByLabel(/e-?mail/i).fill(email);
    await page
      .getByLabel(/senha|password/i)
      .first()
      .fill(password);
    await page.getByRole('button', { name: /entrar|sign in/i }).click();
    await page.waitForURL(/\/app/);

    const target = new URL(args.path, baseUrl).href;
    await page.goto(target);
    await settle({ page });
    // A persona of several churches lands on the picker once per session.
    if (
      page.url().includes('/select-church') &&
      !args.path.includes('/select-church')
    ) {
      const cards = page.locator('[data-testid^="select-church-option-"]');
      await (args.church ? cards.filter({ hasText: args.church }) : cards)
        .first()
        .click();
      await page.waitForURL((url) => !url.pathname.includes('/select-church'));
      await page.goto(target);
      await settle({ page });
    }
    await shoot({ page, args, file: join(out, `${tag}.png`) });

    if (args.click) {
      await page
        .getByRole('button', { name: new RegExp(args.click, 'i') })
        .first()
        .click();
      await settle({ page });
      await shoot({ page, args, file: join(out, `${tag}-click.png`) });
    }
  } finally {
    await browser.close();
  }
}

if (import.meta.main) {
  main().catch((error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
