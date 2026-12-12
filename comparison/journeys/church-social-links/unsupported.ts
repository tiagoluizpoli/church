import {
  addSocial,
  openIdentity,
  saveRefused,
  socialRow,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-social-links.unsupported`: a site the app does not support. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('paste an unsupported site', async ({ page }) => {
      await addSocial(page, 'Colar um link…');
      const link = socialRow(page, 9).getByRole('textbox', { name: 'Link 9' });
      await link.fill('https://example.org/igrejasemente');
      await link.blur();
    }),
    saveRefused(),
  ],
});
