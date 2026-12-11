import { deleteAddress, openIdentity, saveChanges } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.delete.unused`: an unused address leaves at once. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('delete Célula na casa do Marcos', ({ page }) =>
      deleteAddress(page, 'Célula na casa do Marcos'),
    ),
    saveChanges(),
  ],
});
