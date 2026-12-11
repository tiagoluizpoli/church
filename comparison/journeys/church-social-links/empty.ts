import { openIdentity, saveChanges, socialRow } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-social-links.empty`: no Social Link (setup deletes the eight seeded). */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('delete every Social Link', async ({ page }) => {
      for (let left = 8; left > 0; left -= 1) {
        await socialRow(page, 1)
          .getByRole('button', { name: /^Excluir / })
          .click();
      }
    }),
    saveChanges(),
  ],
});
