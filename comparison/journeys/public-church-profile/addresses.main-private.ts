import { openIdentity, openPublicPage, saveChanges } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `public-church-profile.addresses.main-private`: only the public addresses, no map. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: the Main Address (Templo) made private.
    openIdentity(),
    act('make Templo private', ({ page }) =>
      page.getByRole('switch', { name: 'Público: Templo' }).click(),
    ),
    saveChanges(),
    openPublicPage(),
  ],
});
