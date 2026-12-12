import { openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-identity-basics.preview.phone`: “Ver prévia” opens the preview from the bottom. */
export default defineJourney({
  persona: 'church-owner',
  viewport: 'phone',
  steps: [
    openIdentity(),
    act('tap Ver prévia', async ({ page }) => {
      await page.getByRole('button', { name: 'Ver prévia' }).click();
      await page
        .getByRole('dialog', { name: 'Como sua igreja aparece' })
        .waitFor();
    }),
    act('press Esc', async ({ page }) => {
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }),
  ],
});
