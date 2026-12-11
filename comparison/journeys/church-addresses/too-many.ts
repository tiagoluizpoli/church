import {
  confirmAddress,
  fillAddress,
  openIdentity,
  openManualAddress,
  saveRefused,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.too-many`: a 51st address is refused with no marked row. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('add 48 addresses, 51 in all', async ({ page }) => {
      for (let n = 4; n <= 51; n += 1) {
        await openManualAddress(page);
        await fillAddress(page, {
          street: 'Rua das Flores',
          number: String(n),
          bairro: 'Taquaral',
          city: 'Campinas',
        });
        await confirmAddress(page, 'Adicionar');
      }
    }),
    saveRefused(),
  ],
});
