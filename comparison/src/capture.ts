import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { ROOT } from '@/baseline';
import { RENDER_TIME_ZONE, type Viewport } from '@/unit';

/**
 * Fixed rendering for both sides (#1561): one viewport per form factor, pt-BR,
 * São Paulo time, reduced motion, light scheme, no service worker. Each route's
 * first state is captured as a full-page screenshot once the page has settled.
 */

export const VIEWPORTS: Record<
  Viewport,
  { width: number; height: number; isMobile: boolean }
> = {
  desktop: { width: 1440, height: 900, isMobile: false },
  phone: { width: 412, height: 915, isMobile: true },
};

/**
 * Regions that change on their own between two renders of the same data.
 * Masks hide them on both sides; never loosen the comparison instead.
 * Besides these, text naming the side's own host is rewritten to one
 * placeholder before every screenshot: each side is served from its own
 * origin (the Church's public link on /app/church-identity shows it), which is
 * where it runs, not what it does. A mask would not do: the two hosts differ
 * in length, so their boxes would too.
 */
export const MASKS: string[] = [
  // Google's embed, a fixed-size box: its tiles (or, where the key refuses the
  // side's origin, an error naming that origin) come from Google, not the app.
  'iframe[src^="https://www.google.com/maps/embed/"]',
  // The address dialog's Google map: tiles, or Google's own error for the side's origin.
  '[role="application"][aria-label="Mapa com pino arrastável"]',
  // A resend countdown ticks every second ("Reenviar em 58s"): a journey
  // captures it at a different second on each side, and its width changes
  // with the digits, so the row that holds it is masked.
  ':has(> button:has-text("Reenviar em"))',
  // A typed verification code is random: each side's server sends its own.
  'input[autocomplete="one-time-code"]',
];

/**
 * Text that changes on its own and sizes its own box, so a mask would differ
 * in width: it is hidden in a box of fixed size on both sides instead. The
 * Schedule board's "Sincronizado há 19s" counts seconds since its last read
 * (and reads "Atualizando…" while it refetches, every 30s).
 */
const STEADY_STYLE = `[data-testid="cycle-builder-synced-at"] {
  display: inline-block; width: 12em; visibility: hidden;
}`;

/** A full page (up to MAX_HEIGHT tall) takes longer than an action under load. */
const SCREENSHOT_TIMEOUT_MS = 60_000;

/** Playwright's own per-pixel colour tolerance; anti-aliased pixels are ignored. */
const COMPARISON = { threshold: 0.2, maxDiffPixels: 0 } as const;

/** The app scrolls inside its shell, so the viewport grows to show it all. */
const MAX_HEIGHT = 16_000;
const SETTLE_INTERVAL_MS = 400;
const SETTLE_ATTEMPTS = 15;
const NAVIGATION_TIMEOUT_MS = 60_000;

type PngComparator = (
  actual: Buffer,
  expected: Buffer,
  options: typeof COMPARISON,
) => { errorMessage: string; diff?: Buffer } | null;

/** Playwright's comparator (`toHaveScreenshot`'s), from the hoisted test runner's core. */
function pngComparator(): PngComparator {
  const require = createRequire(import.meta.resolve('@playwright/test'));
  const core = require('playwright-core/lib/coreBundle') as {
    utils: { getComparator(mime: string): PngComparator };
  };
  return core.utils.getComparator('image/png');
}

const comparator = pngComparator();

export interface Comparison {
  same: boolean;
  diff?: Buffer;
  message?: string;
}

export function compareScreens(baseline: Buffer, branch: Buffer): Comparison {
  const result = comparator(branch, baseline, COMPARISON);
  if (!result) return { same: true };
  return { same: false, diff: result.diff, message: result.errorMessage };
}

export async function newSideContext(
  browser: Browser,
  viewport: Viewport,
): Promise<BrowserContext> {
  const { width, height, isMobile } = VIEWPORTS[viewport];
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    isMobile,
    hasTouch: isMobile,
    locale: 'pt-BR',
    timezoneId: RENDER_TIME_ZONE,
    reducedMotion: 'reduce',
    colorScheme: 'light',
    serviceWorkers: 'block',
  });
  // The sides are served over plain http on a non-local host, which is no secure context, so
  // the browser leaves out `crypto.randomUUID`; production runs on https, so it is put back.
  await context.addInitScript(() => {
    if (typeof crypto.randomUUID === 'function') return;
    Object.defineProperty(crypto, 'randomUUID', {
      value: () => {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
        bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
        const hex = [...bytes]
          .map((byte) => byte.toString(16).padStart(2, '0'))
          .join('');
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
      },
    });
  });
  await context.route(GOOGLE_FONTS, async (route) => {
    const font = await fontResponse({
      url: route.request().url(),
      // With the browser's own headers: Google picks the font format by user agent.
      get: async () => {
        const response = await route.fetch();
        return {
          ok: response.ok(),
          contentType: response.headers()['content-type'] ?? 'text/css',
          body: await response.body(),
        };
      },
    });
    await route.fulfill({
      status: 200,
      contentType: font.contentType,
      headers: { 'access-control-allow-origin': '*' },
      body: font.body,
    });
  });
  return context;
}

/** The app's web fonts come from Google; the internet is not part of the comparison. */
export const GOOGLE_FONTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;

/**
 * A Google Fonts response from the machine's cache, fetched (with retries) the
 * first time: a stylesheet that failed or came late once left a whole side in
 * the fallback font. Both sides and every run get the same bytes.
 */
export interface FontFetch {
  ok: boolean;
  contentType: string;
  body: Buffer;
}

export async function fontResponse(input: {
  url: string;
  get: () => Promise<FontFetch>;
  cache?: string;
}): Promise<{ contentType: string; body: Buffer }> {
  const cache = input.cache ?? path.join(homedir(), ROOT, 'fonts');
  const file = path.join(
    cache,
    createHash('sha256').update(input.url).digest('hex'),
  );
  if (!existsSync(file)) {
    let fetched: FontFetch | undefined;
    for (let attempt = 1; attempt <= 3 && !fetched?.ok; attempt += 1) {
      fetched = await input.get().catch(() => undefined);
    }
    if (!fetched?.ok) throw new Error(`font fetch failed: ${input.url}`);
    mkdirSync(cache, { recursive: true });
    // Written aside, then renamed: a parallel unit never reads half a file.
    const aside = `${file}.${process.pid}`;
    writeFileSync(`${file}.type`, fetched.contentType);
    writeFileSync(aside, fetched.body);
    renameSync(aside, file);
  }
  return {
    contentType: readFileSync(`${file}.type`, 'utf8'),
    body: readFileSync(file),
  };
}

export interface SignInInput {
  context: BrowserContext;
  serverUrl: string;
  baseUrl: string;
  email: string;
  password: string;
  churchId: string | null;
}

/** Signs in over HTTP and selects the Active Church before any page loads. */
export async function signIn({
  context,
  serverUrl,
  baseUrl,
  email,
  password,
  churchId,
}: SignInInput) {
  const headers = { Origin: baseUrl };
  const signedIn = await context.request.post(
    `${serverUrl}/api/auth/sign-in/email`,
    { data: { email, password }, headers },
  );
  if (!signedIn.ok()) {
    throw new Error(
      `sign-in of ${email} failed (${signedIn.status()}): ${await signedIn.text()}`,
    );
  }
  if (!churchId) return;
  const selected = await context.request.post(
    `${serverUrl}/api/v1/active-church/select`,
    { data: { churchId }, headers },
  );
  if (!selected.ok()) {
    throw new Error(
      `Active Church select for ${email} failed (${selected.status()}): ${await selected.text()}`,
    );
  }
}

/** The tallest scroll overflow on the page: the shell's, or the document's. */
function overflowHeight(): number {
  let extra = 0;
  for (const element of document.querySelectorAll<HTMLElement>('*')) {
    const style = getComputedStyle(element);
    const scrolls = style.overflowY === 'auto' || style.overflowY === 'scroll';
    if (scrolls || element === document.scrollingElement) {
      extra = Math.max(extra, element.scrollHeight - element.clientHeight);
    }
  }
  return extra;
}

/** No request in flight, fonts loaded, nothing marked busy. */
async function settle(
  page: Pick<Page, 'waitForLoadState' | 'evaluate' | 'waitForFunction'>,
) {
  await page.waitForLoadState('networkidle', {
    timeout: NAVIGATION_TIMEOUT_MS,
  });
  // fonts.ready resolves before layout has asked for a face (a fallback heading got
  // captured once), so load every declared face first.
  await page.evaluate(async () => {
    await Promise.all(
      [...document.fonts].map((face) => face.load().catch(() => undefined)),
    );
    await document.fonts.ready;
  });
  // Downloaded is not painted: a busy machine can still show a CSS backdrop
  // undecoded (black) in two equal screenshots, so wait for every image.
  await page.evaluate(async () => {
    const urls = new Set<string>();
    for (const element of document.querySelectorAll('*')) {
      const background = getComputedStyle(element).backgroundImage;
      for (const match of background.matchAll(/url\("?(.+?)"?\)/g)) {
        if (match[1]) urls.add(match[1]);
      }
    }
    for (const image of document.images) {
      if (image.currentSrc) urls.add(image.currentSrc);
    }
    await Promise.all(
      [...urls].map((src) => {
        const image = new Image();
        image.src = src;
        return image.decode().catch(() => undefined);
      }),
    );
    await new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(done)),
    );
  });
  await page
    .waitForFunction(
      () => !document.querySelector('[aria-busy="true"]'),
      null,
      {
        timeout: 15_000,
      },
    )
    .catch(() => undefined);
}

const HOST_PLACEHOLDER = 'side.localhost';

/** Runs in the page: replaces `host` in every text node. */
function replaceHost({
  host,
  placeholder,
}: {
  host: string;
  placeholder: string;
}) {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeValue?.includes(host)) {
      node.nodeValue = node.nodeValue.replaceAll(host, placeholder);
    }
  }
}

async function screenshot(
  page: Page,
  host: string,
  masks: string[] = [],
): Promise<Buffer> {
  await page.evaluate(replaceHost, { host, placeholder: HOST_PLACEHOLDER });
  return page.screenshot({
    fullPage: true,
    animations: 'disabled',
    caret: 'hide',
    mask: [...MASKS, ...masks].map((selector) => page.locator(selector)),
    maskColor: '#FF00FF',
    style: STEADY_STYLE,
    timeout: SCREENSHOT_TIMEOUT_MS,
  });
}

/**
 * How far a navigation waits before the settle step takes over. Not `load`:
 * that waits for Google's Maps embed and web fonts, which sometimes never
 * finish, so the open timed out (#1564). The settle step decides when the
 * page is ready to capture.
 */
export const OPEN_WAIT_UNTIL = 'domcontentloaded';

/** Opens the URL and waits until the page has settled. */
export async function openPage(
  page: Pick<
    Page,
    'goto' | 'waitForLoadState' | 'evaluate' | 'waitForFunction'
  >,
  url: string,
) {
  await page.goto(url, {
    waitUntil: OPEN_WAIT_UNTIL,
    timeout: NAVIGATION_TIMEOUT_MS,
  });
  await settle(page);
}

export interface Capture {
  image: Buffer;
  finalUrl: string;
  /** False when the page never rendered the same twice in a row. */
  stable: boolean;
}

/**
 * Opens the URL in a fresh page, waits for it to settle, grows the viewport to
 * the content, and takes screenshots until two in a row are identical.
 */
export async function capture(
  context: BrowserContext,
  url: string,
  viewport: Viewport,
): Promise<Capture> {
  const page = await context.newPage();
  try {
    await openPage(page, url);
    return await captureSettled({ page, viewport });
  } finally {
    await page.close();
  }
}

export interface CaptureSettledInput {
  page: Page;
  viewport: Viewport;
  /**
   * For a journey's step: the page may still be changing screens, so the
   * content's height is measured until two readings agree, and the viewport
   * goes back to its own size afterwards, for the next step.
   */
  journeyStep?: boolean;
  /** The journey's own masks (`JourneyScript.masks`). */
  masks?: string[];
}

/** The overflow once two readings a settle interval apart agree. */
async function steadyOverflow(page: Page): Promise<number> {
  let extra = await page.evaluate(overflowHeight);
  for (let attempt = 0; attempt < SETTLE_ATTEMPTS; attempt += 1) {
    await page.waitForTimeout(SETTLE_INTERVAL_MS);
    await settle(page);
    const again = await page.evaluate(overflowHeight);
    if (again === extra) return extra;
    extra = again;
  }
  return extra;
}

/**
 * The page as it is now: waits for it to settle, grows the viewport to the
 * content, and takes screenshots until two in a row are identical. The
 * journeys lane (#1564) captures after every step this way.
 */
export async function captureSettled({
  page,
  viewport,
  journeyStep = false,
  masks = [],
}: CaptureSettledInput): Promise<Capture> {
  const { width, height } = VIEWPORTS[viewport];
  await settle(page);
  const extra = journeyStep
    ? await steadyOverflow(page)
    : await page.evaluate(overflowHeight);
  if (extra > 0) {
    await page.setViewportSize({
      width,
      height: Math.min(height + extra, MAX_HEIGHT),
    });
    await settle(page);
  }
  try {
    const host = new URL(page.url()).host;
    let previous = await screenshot(page, host, masks);
    for (let attempt = 0; attempt < SETTLE_ATTEMPTS; attempt += 1) {
      await page.waitForTimeout(SETTLE_INTERVAL_MS);
      const current = await screenshot(page, host, masks);
      if (current.equals(previous)) {
        return { image: current, finalUrl: page.url(), stable: true };
      }
      previous = current;
    }
    return { image: previous, finalUrl: page.url(), stable: false };
  } finally {
    if (journeyStep && extra > 0) {
      await page.setViewportSize({ width, height });
    }
  }
}
