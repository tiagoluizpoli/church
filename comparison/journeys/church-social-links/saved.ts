import {
  addSocial,
  openIdentity,
  openPublicPage,
  saveChanges,
  socialRow,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-social-links.saved`: an Instagram link from the menu, then a pasted TikTok. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('add Instagram and type the handle', async ({ page }) => {
      await addSocial(page, 'Instagram');
      await socialRow(page, 9)
        .getByRole('textbox', { name: 'Link 9' })
        .fill('https://instagram.com/sementejovens');
      await socialRow(page, 9)
        .getByRole('textbox', { name: 'Descrição 9' })
        .fill('Jovens');
    }),
    act('paste a TikTok link without https', async ({ page }) => {
      await addSocial(page, 'Colar um link…');
      await socialRow(page, 10)
        .getByRole('textbox', { name: 'Link 10' })
        .fill('tiktok.com/@igrejasemente');
      await socialRow(page, 10)
        .getByRole('textbox', { name: 'Link 10' })
        .blur();
    }),
    saveChanges(),
    openPublicPage(),
  ],
});
