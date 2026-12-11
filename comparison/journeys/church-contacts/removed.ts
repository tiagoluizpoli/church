import { openIdentity, openPublicPage, saveChanges } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.removed`: the e-mail contact removed and saved. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('remove contact 2', ({ page }) =>
      page.getByRole('button', { name: 'Remover contato 2' }).click(),
    ),
    saveChanges(),
    openPublicPage(),
  ],
});
