import { openMinistry } from '../_people';
import { openArchive } from './_settings';
import { act, defineJourney } from '@/journey';

/** Leaf `rename-or-archive-ministry.archive-refused`: Recepção takes part in upcoming Events. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openMinistry('Recepção', 'Configurações'),
    openArchive(),
    act('press Arquivar', async ({ page }) => {
      await page.getByRole('button', { name: 'Arquivar', exact: true }).click();
      await page
        .getByText(
          /Este ministério ainda participa de eventos que não terminaram/,
        )
        .waitFor();
      await page
        .getByRole('alertdialog')
        .or(page.getByRole('dialog'))
        .waitFor({ state: 'detached' });
    }),
  ],
});
