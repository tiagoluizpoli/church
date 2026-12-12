import { openBlock, openUsualSetup } from '../_usual-setup';
import { act, defineJourney } from '@/journey';

/** Leaf `usual-setup.missing-catalogs`: Recepção has no Sector, so nothing can be counted. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openUsualSetup('Recepção'),
    openBlock('Culto 10:30'),
    act('tick Serve neste horário', async ({ page }) => {
      await page.getByRole('checkbox', { name: 'Serve neste horário' }).check();
      await page.getByText('Ainda não há setores.', { exact: false }).waitFor();
    }),
  ],
});
