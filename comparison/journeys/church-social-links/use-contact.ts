import {
  addSocial,
  openIdentity,
  saveRefused,
  socialRow,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-social-links.use-contact`: a wa.me link must be a Contact. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('paste a wa.me link', async ({ page }) => {
      await addSocial(page, 'Colar um link…');
      const link = socialRow(page, 9).getByRole('textbox', { name: 'Link 9' });
      await link.fill('https://wa.me/5519988887777');
      await link.blur();
    }),
    saveRefused(),
  ],
});
