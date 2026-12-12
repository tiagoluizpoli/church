import { openInvitations } from '../_shared/people';
import { act, defineJourney } from '@/journey';

/** Leaf `manage-invitations.list.filtered`: Situação “Encerrado” brings declined and revoked. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openInvitations(),
    act('filter Situação by Encerrado', async ({ page }) => {
      await page.getByRole('combobox', { name: 'Situação' }).click();
      await page.getByRole('option', { name: 'Encerrado' }).click();
      await page.keyboard.press('Escape');
      await page.waitForURL((url) => url.search.includes('status'));
    }),
  ],
});
