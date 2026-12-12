import { createMinistry, openMinistry } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `ministry-overview.guide-dismissed`: dismissed everywhere; the link brings it back. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openMinistry('Recepção'),
    act('press Dispensar', async ({ page }) => {
      await page.getByRole('button', { name: 'Dispensar' }).click();
      await page
        .getByRole('button', { name: 'Guia de configuração' })
        .or(page.getByRole('link', { name: 'Guia de configuração' }))
        .waitFor();
    }),
    act('create the Ministry Louvor', async ({ api }) => {
      await createMinistry(api, 'Louvor');
    }),
    openMinistry('Louvor'),
    act('press Guia de configuração', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Guia de configuração' })
        .or(page.getByRole('link', { name: 'Guia de configuração' }))
        .click();
      await page.getByText('Configurando seu ministério').waitFor();
    }),
  ],
});
