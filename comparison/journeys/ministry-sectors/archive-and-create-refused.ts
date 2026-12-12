import { chooseItem } from '../_catalog';
import { openMinistry } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `ministry-sectors.archive-and-create-refused`: Maternal is used by upcoming planning. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMinistry('Kids'),
    chooseItem('Maternal', 'Renomear'),
    act('press Arquivar e criar um novo', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Arquivar e criar um novo' })
        .click();
      await page
        .getByRole('button', { name: 'Arquivar e adicionar novo' })
        .waitFor();
    }),
    act('press Arquivar e adicionar novo', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Arquivar e adicionar novo' })
        .click();
      await page
        .getByText(/Este setor ainda é usado no planejamento futuro/)
        .waitFor();
      await page.getByRole('button', { name: 'Fechar' }).first().waitFor();
    }),
  ],
});
