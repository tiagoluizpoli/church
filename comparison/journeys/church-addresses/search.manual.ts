import {
  addressDialog,
  openIdentity,
  openManualAddress,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.search.manual`: the empty fields, “Adicionar” off until filled. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('press Adicionar endereço manualmente', ({ page }) =>
      openManualAddress(page),
    ),
    act('fill only the street', ({ page }) =>
      addressDialog(page)
        .getByRole('textbox', { name: 'Rua' })
        .fill('Rua das Flores'),
    ),
  ],
});
