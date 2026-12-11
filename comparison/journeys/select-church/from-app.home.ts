import { openChurchMenu, waitUntilOpened } from '../_lib/churches';
import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `select-church.from-app.home`: from Pessoas, which Igreja Colheita does
 * not offer a plain Member, picking Igreja Colheita reopens on its Home.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/people'),
    act('open the lobby from the Church menu', async ({ page }) => {
      await openChurchMenu(page);
      await page
        .getByRole('menuitem', { name: 'Abrir lista de igrejas' })
        .click();
      await page.waitForURL((url) => url.pathname === '/app/select-church');
    }),
    act('pick Igreja Colheita', async ({ page }) => {
      await page.getByRole('button', { name: /Igreja Colheita/ }).click();
      await page.waitForURL((url) => url.pathname === '/app');
      await waitUntilOpened(page);
    }),
  ],
});
