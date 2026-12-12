import {
  addressDialog,
  fillAddress,
  openIdentity,
  openManualAddress,
  RUA_DAS_FLORES,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.add.cancelled`: “Cancelar” adds nothing. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('fill a new address', async ({ page }) => {
      await openManualAddress(page);
      await fillAddress(page, RUA_DAS_FLORES);
    }),
    act('press Cancelar', async ({ page }) => {
      await addressDialog(page)
        .getByRole('button', { name: 'Cancelar' })
        .first()
        .click();
      await addressDialog(page).waitFor({ state: 'detached' });
    }),
  ],
});
