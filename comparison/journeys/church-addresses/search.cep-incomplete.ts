import { addressDialog, openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.search.cep-incomplete`: part of a CEP. */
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
    act('search “13012” with Enter', async ({ page }) => {
      const search = addressDialog(page).getByRole('searchbox', {
        name: 'Buscar endereço',
      });
      await search.fill('13012');
      await search.press('Enter');
      await addressDialog(page)
        .getByText('Digite um CEP com 8 números.', { exact: false })
        .waitFor();
    }),
  ],
});
