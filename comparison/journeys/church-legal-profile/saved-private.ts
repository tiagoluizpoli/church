import {
  fillField,
  openIdentity,
  openPublicPage,
  saveChanges,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-legal-profile.saved-private`: an unmasked CNPJ saved with Público off. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('CNPJ', '11444777000161'),
    act('turn Público off', ({ page }) =>
      page
        .getByRole('switch', { name: 'Mostrar dados jurídicos ao público' })
        .click(),
    ),
    saveChanges(),
    openPublicPage(),
  ],
});
