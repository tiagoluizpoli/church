import type { Page } from '@playwright/test';

/**
 * sonner stops every toast's timer while the document says it is hidden. Hovering held it only
 * until one toast was left (sonner then drops the hover), and not at all under an open dialog,
 * which blocks the pointer. The event does not bubble, so the app's window listeners stay out.
 */
async function holdToasts(page: Page, hold: boolean) {
  await page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hidden,
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hold);
}

/** Waits for a toast with this text to show and holds it there until `toastGone`; returns it. */
export async function toastCame(page: Page, text: string | RegExp) {
  const toast = page
    .locator('[data-sonner-toast]')
    .filter({ hasText: text })
    .first();
  await toast.waitFor();
  await holdToasts(page, true);
  return toast;
}

/** Waits until a toast with this text is gone, so the capture holds no timer. */
export async function toastGone(page: Page, text: string | RegExp) {
  // Lets go of a toast `toastCame` holds, and takes the pointer off one.
  await holdToasts(page, false);
  await page.mouse.move(0, 0);
  await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: text })
    .first()
    .waitFor({ state: 'detached', timeout: 30_000 });
}

/** Waits for a text to show, then for it to close (a toast closes on a timer). */
export async function toastCameAndWent(page: Page, text: string) {
  await page.getByText(text).first().waitFor();
  await page.getByText(text).first().waitFor({ state: 'detached' });
}
