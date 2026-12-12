import {
  addressDialog,
  confirmAddress,
  openIdentity,
  saveChanges,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.edited`: the pencil, a new number, “Aplicar”, save. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('edit Célula na casa do Marcos', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Editar Célula na casa do Marcos' })
        .click();
      await addressDialog(page).waitFor();
    }),
    act('change the number', ({ page }) =>
      addressDialog(page).getByRole('textbox', { name: 'Número' }).fill('90'),
    ),
    act('press Aplicar', ({ page }) => confirmAddress(page, 'Aplicar')),
    saveChanges(),
  ],
});
