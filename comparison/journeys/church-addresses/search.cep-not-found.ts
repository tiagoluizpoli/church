import { addressDialog, openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.search.cep-not-found`: a CEP that does not exist. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('press Adicionar endereço', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Adicionar endereço', exact: true })
        .click();
      await addressDialog(page).waitFor();
    }),
    act('search “99999999” with Enter', async ({ page }) => {
      const search = addressDialog(page).getByRole('searchbox', {
        name: 'Buscar endereço',
      });
      await search.fill('99999999');
      await search.press('Enter');
      await addressDialog(page)
        .getByText('CEP não encontrado', { exact: false })
        .waitFor();
    }),
  ],
});
