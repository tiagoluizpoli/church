import { openMinistry } from '../_people';
import { openArchive } from './_settings';
import { act, defineJourney } from '@/journey';

/** Leaf `rename-or-archive-ministry.archive-cancel`: Cancelar keeps the Ministry. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMinistry('Recepção', 'Configurações'),
    openArchive(),
    act('press Cancelar', async ({ page }) => {
      await page.getByRole('button', { name: 'Cancelar' }).click();
      await page
        .getByRole('alertdialog')
        .or(page.getByRole('dialog'))
        .waitFor({ state: 'detached' });
    }),
  ],
});
