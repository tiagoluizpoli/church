import { chooseItem } from '../_catalog';
import { openMinistry } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `ministry-sectors.archive-refused`: Kids' Maternal is used by upcoming planning. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openMinistry('Kids'),
    chooseItem('Maternal', 'Arquivar'),
    act('press Arquivar', async ({ page }) => {
      await page
        .getByRole('alertdialog')
        .or(page.getByRole('dialog'))
        .getByRole('button', { name: 'Arquivar', exact: true })
        .click();
      await page
        .getByText(/Este setor ainda é usado no planejamento futuro/)
        .waitFor();
    }),
  ],
});
