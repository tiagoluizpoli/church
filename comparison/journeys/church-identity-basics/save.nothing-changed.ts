import { openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-identity-basics.save.nothing-changed`: no save bar, Ctrl+S does nothing. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('press Ctrl+S', async ({ page }) => {
      await page.getByRole('textbox', { name: 'Nome da igreja' }).focus();
      await page.keyboard.press('Control+s');
    }),
  ],
});
