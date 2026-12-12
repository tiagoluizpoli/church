import {
  openIdentity,
  openPublicPage,
  saveChanges,
  socialRow,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-social-links.reordered`: Instagram moved below YouTube. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('move Instagram down', ({ page }) =>
      socialRow(page, 1)
        .getByRole('button', { name: 'Descer Instagram' })
        .click(),
    ),
    saveChanges(),
    openPublicPage(),
  ],
});
