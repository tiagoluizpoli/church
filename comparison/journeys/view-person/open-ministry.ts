import { openPerson } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `view-person.open-ministry`: the eye on a Ministry row opens its Membros tab. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Beatriz Ferreira'),
    act('press the eye on Projeção', async ({ page }) => {
      await page
        .getByRole('link', { name: 'Ver os membros de Projeção' })
        .click();
      await page.waitForURL((url) => url.pathname.endsWith('/members'));
      await page.getByRole('heading', { level: 1, name: 'Projeção' }).waitFor();
    }),
  ],
});
