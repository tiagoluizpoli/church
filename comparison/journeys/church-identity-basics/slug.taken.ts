import { fillField, openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-identity-basics.slug.taken`: another Church's link, saved anyway. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('type Igreja Colheita’s link and leave the field', async ({ page }) => {
      await page
        .getByRole('textbox', { name: 'Link da igreja' })
        .fill('igreja-colheita');
      await page.getByRole('textbox', { name: 'Link da igreja' }).blur();
      await page
        .getByText('Esse link não está disponível. Escolha outro.')
        .waitFor();
    }),
    act('save', ({ page }) =>
      page.getByRole('button', { name: 'Salvar alterações' }).click(),
    ),
    act('confirm Mudar o link', async ({ page }) => {
      await page.getByRole('button', { name: 'Mudar o link' }).click();
      await page
        .getByText('Nada foi salvo', { exact: false })
        .first()
        .waitFor();
    }),
    fillField('Nome da igreja', 'Igreja Semente', 'look at the form again'),
  ],
});
