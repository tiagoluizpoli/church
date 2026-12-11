import { addressDialog, openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.search.cep-found`: a CEP fills the address (ViaCEP). */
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
    act('search “13012100” with Enter', async ({ page }) => {
      const search = addressDialog(page).getByRole('searchbox', {
        name: 'Buscar endereço',
      });
      await search.fill('13012100');
      await search.press('Enter');
      await addressDialog(page)
        .getByText('Endereço preenchido pelo CEP', { exact: false })
        .waitFor();
    }),
  ],
});
