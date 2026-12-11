import {
  addSocial,
  choose,
  openIdentity,
  socialRow,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-social-links.network-switched`: the handle and the untouched start follow the network. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('switch the first link to TikTok', ({ page }) =>
      choose(
        page,
        socialRow(page, 1).getByRole('combobox', { name: 'Rede 1' }),
        'TikTok',
      ),
    ),
    act('add an untouched YouTube row and switch it to X', async ({ page }) => {
      await addSocial(page, 'YouTube');
      await choose(
        page,
        socialRow(page, 9).getByRole('combobox', { name: 'Rede 9' }),
        'X',
      );
    }),
    act('switch a custom address to LinkedIn', ({ page }) =>
      choose(
        page,
        socialRow(page, 4).getByRole('combobox', { name: 'Rede 4' }),
        'LinkedIn',
      ),
    ),
  ],
});
