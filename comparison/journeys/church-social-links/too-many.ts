import {
  addSocial,
  openIdentity,
  saveRefused,
  socialRow,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-social-links.too-many`: a 51st link is refused with no marked row. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('add 43 Instagram links, 51 in all', async ({ page }) => {
      for (let n = 9; n <= 51; n += 1) {
        await addSocial(page, 'Instagram');
        await socialRow(page, n)
          .getByRole('textbox', { name: `Link ${n}` })
          .fill(`https://instagram.com/semente${n}`);
      }
    }),
    saveRefused(),
  ],
});
