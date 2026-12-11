import { createMinistry } from '../_people';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-ministries.load-more`: past one page (20), Carregar mais adds the rest. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    act('create 20 more Ministries', async ({ api }) => {
      for (let n = 1; n <= 20; n += 1) {
        await createMinistry(api, `Ministério ${String(n).padStart(2, '0')}`);
      }
    }),
    navigate('/app/ministries'),
    act('press Carregar mais', async ({ page }) => {
      await page.getByRole('button', { name: 'Carregar mais' }).click();
      await page.getByRole('link', { name: 'Ver Recepção' }).waitFor();
    }),
  ],
});
