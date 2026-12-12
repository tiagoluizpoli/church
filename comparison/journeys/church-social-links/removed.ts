import {
  openIdentity,
  openPublicPage,
  saveChanges,
  socialRow,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-social-links.removed`: the Church’s YouTube link deleted. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('delete YouTube', ({ page }) =>
      socialRow(page, 2)
        .getByRole('button', { name: 'Excluir YouTube' })
        .click(),
    ),
    saveChanges(),
    openPublicPage(),
  ],
});
