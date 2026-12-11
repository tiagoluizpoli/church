import type { Page } from '@playwright/test';

/**
 * The bell and the Notifications page, as journeys drive them (#1564).
 */

/** Opens the bell in the top bar (a panel on a computer, a drawer on a phone). */
export async function openBell(page: Page) {
  await page
    .getByRole('button', { name: /^Notificações/ })
    .locator('visible=true')
    .first()
    .click();
  await page.getByRole('dialog').waitFor();
}

/** Clicks the unread notification whose title starts with `title`, in the open bell. */
export async function clickUnread(page: Page, title: string | RegExp) {
  const pattern =
    typeof title === 'string'
      ? new RegExp(`^Não lida: ${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
      : title;
  await page
    .getByRole('dialog')
    .getByRole('button', { name: pattern })
    .first()
    .click();
}

/** Picks an option of one of the page's filters (Tipo, Ministério). */
export async function pickFilter(page: Page, filter: string, option: string) {
  await page.getByRole('combobox', { name: filter }).click();
  await page.getByRole('option', { name: option }).click();
}

/** Waits until the Notifications page has loaded its list. */
export async function waitForInbox(page: Page) {
  await page
    .getByText('Carregando notificações…')
    .waitFor({ state: 'detached' });
}
