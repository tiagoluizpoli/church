import { openIdentity, openPublicPage, saveChanges } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.made-public`: a private address made public. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('turn Público for Célula na casa do Marcos', ({ page }) =>
      page
        .getByRole('switch', { name: 'Público: Célula na casa do Marcos' })
        .click(),
    ),
    saveChanges(),
    openPublicPage(),
  ],
});
