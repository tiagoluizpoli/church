import type { Page } from '@playwright/test';

/** Waits for a toast with this text to show and holds it there (hovering stops its timer); returns it. */
export async function toastCame(page: Page, text: string | RegExp) {
  const toast = page
    .locator('[data-sonner-toast]')
    .filter({ hasText: text })
    .first();
  await toast.waitFor();
  await toast.hover();
  return toast;
}

/** Waits until a toast with this text is gone, so the capture holds no timer. */
export async function toastGone(page: Page, text: string | RegExp) {
  // Lets go of a toast `toastCame` holds.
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
