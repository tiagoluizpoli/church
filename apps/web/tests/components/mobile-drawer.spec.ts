import { m } from '@church/i18n/messages';
import { type CDPSession, expect, type Locator, test } from '@playwright/test';
import { CHURCH_ADMIN_STORAGE_STATE } from '@/tests/fixtures/shared-personas';

// #2020 — a phone menu taller than the screen scrolls by touch inside its sheet.
const PT = { locale: 'pt-BR' } as const;
const SWIPE_STEPS = 10;
const SWIPE_FRAME_MS = 16;
/** A swipe longer than the quarter of the sheet that lets go of it. */
const SWIPE_PX = 200;

test.use({
  storageState: CHURCH_ADMIN_STORAGE_STATE,
  viewport: { width: 360, height: 560 },
  hasTouch: true,
  isMobile: true,
});

interface SwipeInput {
  client: CDPSession;
  list: Locator;
  /** Positive moves the finger down. */
  distance: number;
}

async function swipe({ client, list, distance }: SwipeInput): Promise<void> {
  const box = await list.boundingBox();
  if (!box) throw new Error('The menu list has no box');
  const x = box.x + box.width / 2;
  const startY = box.y + box.height / 2 - distance / 2;
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y: startY }],
  });
  for (let step = 1; step <= SWIPE_STEPS; step++) {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: startY + (distance * step) / SWIPE_STEPS }],
    });
    await list.page().waitForTimeout(SWIPE_FRAME_MS);
  }
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
}

test('a phone menu taller than the screen scrolls by touch and still pulls shut', async ({
  page,
}) => {
  await page.goto('/app/modules');
  await page.getByTestId('mobile-drawer-trigger').tap();
  const menu = page.getByTestId('mobile-drawer-content');
  const current = menu.locator('[aria-current="page"]');
  const home = menu.getByRole('link', { name: m.nav_home({}, PT) });
  const close = menu.getByRole('button', { name: m.shell_close({}, PT) });

  await expect(current).toBeInViewport({ ratio: 1 });
  await expect(close).toBeInViewport({ ratio: 1 });
  await expect(home).not.toBeInViewport();

  const client = await page.context().newCDPSession(page);
  const list = menu.locator('.mobile-drawer-body');
  const scrollTop = () => list.evaluate((element) => element.scrollTop);

  // Finger down: the list scrolls back to its first entry and the sheet stays.
  await expect(async () => {
    await swipe({ client, list, distance: SWIPE_PX / 2 });
    expect(await scrollTop()).toBe(0);
  }).toPass();
  await expect(home).toBeInViewport();
  await expect(close).toBeInViewport({ ratio: 1 });

  // Finger up: the last entry is reached.
  await expect(async () => {
    await swipe({ client, list, distance: -SWIPE_PX });
    await expect(current).toBeInViewport({ ratio: 1, timeout: 1000 });
  }).toPass();
  await expect(menu).toBeVisible();

  // Pulled down from its top, the sheet closes.
  await list.evaluate((element) => element.scrollTo({ top: 0 }));
  await expect(async () => {
    await swipe({ client, list, distance: SWIPE_PX });
    await expect(menu).toBeHidden({ timeout: 1000 });
  }).toPass();
});
