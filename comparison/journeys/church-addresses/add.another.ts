import {
  confirmAddress,
  fillAddress,
  openIdentity,
  openManualAddress,
  openPublicPage,
  RUA_DAS_FLORES,
  saveChanges,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.add.another`: a fourth address goes to the end, not main. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('add an address', async ({ page }) => {
      await openManualAddress(page);
      await fillAddress(page, RUA_DAS_FLORES);
      await confirmAddress(page, 'Adicionar');
    }),
    saveChanges(),
    openPublicPage(),
  ],
});
