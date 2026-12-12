import {
  deleteAddress,
  inUseDialog,
  openIdentity,
  saveChanges,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.delete.replacement-then-deleted`: the replacement is deleted too. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('replace Salão anexo by Célula na casa do Marcos', async ({ page }) => {
      await deleteAddress(page, 'Salão anexo');
      const dialog = inUseDialog(page, 'Salão anexo');
      await dialog.getByRole('combobox', { name: 'Substituir por' }).click();
      await page
        .getByRole('option', { name: 'Célula na casa do Marcos' })
        .click();
      await dialog
        .getByRole('button', { name: 'Excluir e substituir' })
        .click();
      await dialog.waitFor({ state: 'detached' });
    }),
    // Célula now holds Salão anexo's uses, so deleting it asks for a replacement too.
    act('delete Célula na casa do Marcos', async ({ page }) => {
      await deleteAddress(page, 'Célula na casa do Marcos');
      await inUseDialog(page, 'Célula na casa do Marcos').waitFor();
    }),
    act('press Excluir e substituir', async ({ page }) => {
      const dialog = inUseDialog(page, 'Célula na casa do Marcos');
      await dialog
        .getByRole('button', { name: 'Excluir e substituir' })
        .click();
      await dialog.waitFor({ state: 'detached' });
    }),
    saveChanges(),
  ],
});
