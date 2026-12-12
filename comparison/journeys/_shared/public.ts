import type { Locator, Page } from '@playwright/test';
import { act, type Step } from '@/journey';

/**
 * Stand-ins for what a tap on the public page hands to the device (the maps
 * app, WhatsApp, the phone): a page on an unreachable origin that shows the
 * address the app opened, so the comparison sees where a link leads without
 * leaving for a third-party site.
 */
const DEVICE = 'http://device.invalid/';

export async function openedByDevice(page: Page, link: Locator) {
  const href = await link.getAttribute('href');
  if (!href) throw new Error('the link has no address');
  await page.context().route(`${DEVICE}**`, (route) => {
    const opens =
      new URL(route.request().url()).searchParams.get('opens') ?? '';
    const text = opens.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><meta charset="utf-8"><body style="font:16px sans-serif;padding:24px">
<p>O aparelho abre:</p><p id="opens" style="word-break:break-all">${text}</p></body>`,
    });
  });
  await page.goto(`${DEVICE}?opens=${encodeURIComponent(href)}`);
}

/** The visitor's device, as the app reads it from the user agent (set before the page loads). */
export const USER_AGENTS = {
  android:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
  ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
} as const;

export const actAsDevice = (device: keyof typeof USER_AGENTS): Step =>
  act(
    `use an ${device === 'ios' ? 'iPhone' : 'Android phone'}`,
    async ({ page }) => {
      await page.addInitScript((agent) => {
        Object.defineProperty(navigator, 'userAgent', { get: () => agent });
      }, USER_AGENTS[device]);
    },
  );

/** Hovering a toast pauses its timer, so the capture sees it steady. */
export async function holdToast(page: Page, text: string | RegExp) {
  const toast = page.getByText(text).first();
  await toast.waitFor();
  await toast.hover();
}
