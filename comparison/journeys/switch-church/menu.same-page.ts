import { openChurchMenu, waitUntilOpened } from '../_lib/churches';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `switch-church.menu.same-page`: switching from Home reopens Igreja Colheita's Home. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app', 'open Home'),
    act('open Trocar de igreja', ({ page }) => openChurchMenu(page)),
    act('pick Igreja Colheita', async ({ page }) => {
      await page.getByRole('menuitem', { name: /Igreja Colheita/ }).click();
      await waitUntilOpened(page);
      await page.getByText('Boas-vindas a Igreja Colheita').first().waitFor();
    }),
  ],
});
