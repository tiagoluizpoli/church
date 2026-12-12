import { openIdentity, openPublicPage, saveChanges } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-addresses.main-changed`: Salão anexo becomes the Main Address. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('make Salão anexo main', ({ page }) =>
      page
        .getByRole('listitem')
        .filter({ hasText: 'Salão anexo' })
        .getByRole('button', { name: 'Tornar principal' })
        .click(),
    ),
    saveChanges(),
    openPublicPage(),
  ],
});
