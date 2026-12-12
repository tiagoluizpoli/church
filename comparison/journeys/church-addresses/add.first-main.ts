import {
  confirmAddress,
  fillAddress,
  openIdentity,
  openManualAddress,
  openPublicPage,
  RUA_DAS_FLORES,
  saveChanges,
} from '../_shared/identity';
import { removeEveryAddress } from './_setup';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.add.first-main`: the first address becomes the Main Address. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    removeEveryAddress(),
    saveChanges('save without addresses'),
    act('add an address', async ({ page }) => {
      await openManualAddress(page);
      await fillAddress(page, RUA_DAS_FLORES);
      await confirmAddress(page, 'Adicionar');
    }),
    saveChanges(),
    openPublicPage(),
  ],
});
