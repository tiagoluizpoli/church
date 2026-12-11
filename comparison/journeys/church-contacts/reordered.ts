import { openIdentity, openPublicPage, saveChanges } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.reordered`: the first contact moved down and saved. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('move contact 1 down', ({ page }) =>
      page.getByRole('button', { name: 'Mover contato 1 para baixo' }).click(),
    ),
    saveChanges(),
    openPublicPage(),
  ],
});
