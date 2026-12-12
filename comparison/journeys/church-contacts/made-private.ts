import {
  contactRow,
  openIdentity,
  openPublicPage,
  saveChanges,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.made-private`: Público off, no question, gone from the public page. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('turn Público off for the Secretaria phone', ({ page }) =>
      contactRow(page, 1).getByRole('switch', { name: 'Público' }).click(),
    ),
    saveChanges(),
    openPublicPage(),
  ],
});
