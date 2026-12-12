import { pickFilter } from '../_people';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-ministries.leader.filtered`: filters over the leader's Ministries only. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    navigate('/app/ministries'),
    act('pick Situação Sem setores', async ({ page }) => {
      await pickFilter(page, 'Situação', 'Sem setores');
      await page
        .getByText('Nenhum ministério corresponde aos filtros.')
        .waitFor();
    }),
    act('press Limpar filtros', async ({ page }) => {
      await page.getByRole('button', { name: 'Limpar filtros' }).click();
      await page.getByRole('link', { name: 'Ver Kids' }).waitFor();
    }),
    act('search Ki', async ({ page }) => {
      await page.getByRole('searchbox', { name: 'Nome' }).fill('Ki');
      await page.keyboard.press('Enter');
      await page.waitForURL((url) => url.searchParams.get('search') === 'Ki');
      await page.getByRole('link', { name: 'Ver Kids' }).waitFor();
    }),
  ],
});
