import { waitForInbox } from '../_lib/notifications';
import { pickFilter } from '../_people';
import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `notifications.page.filtered`: Natália filters Trocas, unread only; a
 * row she reads stays, dimmed; the filters stay in the address on a reload.
 */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    navigate('/app/notifications', 'open the Notifications page'),
    act('pick Tipo: Trocas', async ({ page }) => {
      await waitForInbox(page);
      await pickFilter(page, 'Tipo', 'Trocas');
      await page.waitForURL((url) => url.searchParams.has('category'));
      await waitForInbox(page);
    }),
    act('turn on Só não lidas', async ({ page }) => {
      await page.getByRole('switch', { name: 'Só não lidas' }).click();
      await page.waitForURL((url) => url.searchParams.has('unread'));
      await waitForInbox(page);
    }),
    act('mark the first row read', async ({ page }) => {
      await page
        .getByRole('button', { name: /^Ações de / })
        .first()
        .click();
      await page.getByRole('menuitem', { name: 'Marcar como lida' }).click();
      await page.getByRole('menu').waitFor({ state: 'detached' });
    }),
    act('reload the page', async ({ page }) => {
      await page.reload({ waitUntil: 'load' });
      await waitForInbox(page);
    }),
  ],
});
