import { openIdentity, openPublicPage, saveChanges } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.made-private`: the Main Address made private. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('turn Público for Templo', ({ page }) =>
      page.getByRole('switch', { name: 'Público: Templo' }).click(),
    ),
    saveChanges(),
    openPublicPage(),
  ],
});
