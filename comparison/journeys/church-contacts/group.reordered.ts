import { openIdentity, openPublicPage, saveChanges } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.group.reordered`: Louvor moved above Pastora Helena. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('move Louvor up', ({ page }) =>
      page.getByRole('button', { name: 'Mover Louvor para cima' }).click(),
    ),
    saveChanges(),
    openPublicPage(),
  ],
});
