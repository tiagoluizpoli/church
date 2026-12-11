import { openChurchMenu } from '../_lib/churches';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `switch-church.menu.current`: picking the Church you are in changes nothing. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/people'),
    act('open Trocar de igreja', ({ page }) => openChurchMenu(page)),
    act('pick Igreja Semente', async ({ page }) => {
      await page.getByRole('menuitem', { name: /Igreja Semente/ }).click();
      await page.getByRole('menu').waitFor({ state: 'detached' });
    }),
  ],
});
