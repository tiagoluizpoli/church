import { deleteAddress, inUseDialog } from '../_shared/identity';
import { act, type Step } from '@/journey';

/** Deletes the three seeded addresses; the two in use go to “Sem local”. */
export const removeEveryAddress = (): Step =>
  act('delete every address', async ({ page }) => {
    await deleteAddress(page, 'Célula na casa do Marcos');
    for (const name of ['Salão anexo', 'Templo']) {
      await deleteAddress(page, name);
      const dialog = inUseDialog(page, name);
      await dialog.getByRole('combobox', { name: 'Substituir por' }).click();
      await page.getByRole('option', { name: 'Sem local' }).click();
      await dialog
        .getByRole('button', { name: 'Excluir e substituir' })
        .click();
      await dialog.waitFor({ state: 'detached' });
    }
  });
