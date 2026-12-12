import {
  deleteAddress,
  inUseDialog,
  openIdentity,
  saveChanges,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.delete.replaced`: Salão anexo replaced by the Main Address. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('delete Salão anexo', async ({ page }) => {
      await deleteAddress(page, 'Salão anexo');
      await inUseDialog(page, 'Salão anexo').waitFor();
    }),
    act('press Excluir e substituir', async ({ page }) => {
      const dialog = inUseDialog(page, 'Salão anexo');
      await dialog
        .getByRole('button', { name: 'Excluir e substituir' })
        .click();
      await dialog.waitFor({ state: 'detached' });
    }),
    saveChanges(),
  ],
});
