import {
  addSocial,
  openIdentity,
  saveRefused,
  socialRow,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-social-links.invalid`: a link with spaces is not a web address. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('paste a link with spaces', async ({ page }) => {
      await addSocial(page, 'Colar um link…');
      const link = socialRow(page, 9).getByRole('textbox', { name: 'Link 9' });
      await link.fill('instagram com/igreja semente');
      await link.blur();
    }),
    saveRefused(),
  ],
});
