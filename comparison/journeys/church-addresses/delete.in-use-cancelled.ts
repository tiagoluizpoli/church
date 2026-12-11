import { deleteAddress, inUseDialog, openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.delete.in-use-cancelled`: “Cancelar” keeps the address. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('delete Salão anexo', async ({ page }) => {
      await deleteAddress(page, 'Salão anexo');
      await inUseDialog(page, 'Salão anexo').waitFor();
    }),
    act('press Cancelar', async ({ page }) => {
      const dialog = inUseDialog(page, 'Salão anexo');
      await dialog.getByRole('button', { name: 'Cancelar' }).click();
      await dialog.waitFor({ state: 'detached' });
    }),
  ],
});
