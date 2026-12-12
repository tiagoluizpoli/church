import { waitForInbox } from '../_lib/notifications';
import { pickFilter } from '../_people';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `notifications.page.filtered-empty`: Rafael has no swap notice; "Limpar filtros" brings all back. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    navigate('/app/notifications', 'open the Notifications page'),
    act('pick Tipo: Trocas', async ({ page }) => {
      await waitForInbox(page);
      await pickFilter(page, 'Tipo', 'Trocas');
      await page.getByText('Nenhuma notificação com esses filtros.').waitFor();
    }),
    act('press Limpar filtros', async ({ page }) => {
      await page.getByRole('button', { name: 'Limpar filtros' }).last().click();
      await page.waitForURL((url) => !url.searchParams.has('category'));
      await waitForInbox(page);
    }),
  ],
});
