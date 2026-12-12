import { chooseItem } from '../_catalog';
import { createSector, openMinistry, toastCloses } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `ministry-sectors.archive-and-create`: an unused Sector archived, then a new one. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    act('add the Sector Entrada to Recepção', async ({ api }) => {
      await createSector(api, 'Recepção', 'Entrada');
    }),
    openMinistry('Recepção'),
    chooseItem('Entrada', 'Renomear'),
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
      await toastCloses(page, 'Setor arquivado');
      await page
        .getByRole('dialog')
        .getByText('Adicionar setor')
        .first()
        .waitFor();
    }),
  ],
});
