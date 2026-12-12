import {
  addressDialog,
  confirmAddress,
  fillAddress,
  openIdentity,
  openManualAddress,
  RUA_DAS_FLORES,
  saveRefused,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.save.refused`: the server refuses a CEP without 8 digits. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('add an address with a 5-digit CEP', async ({ page }) => {
      await openManualAddress(page);
      await fillAddress(page, RUA_DAS_FLORES);
      await addressDialog(page)
        .getByRole('textbox', { name: 'CEP' })
        .fill('13087');
      await confirmAddress(page, 'Adicionar');
    }),
    saveRefused(),
    act('open the refused address', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Editar Congregação Taquaral' })
        .click();
      await addressDialog(page).waitFor();
    }),
  ],
});
