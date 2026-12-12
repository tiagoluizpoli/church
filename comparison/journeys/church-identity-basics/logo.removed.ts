import { openIdentity, toastCame } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-identity-basics.logo.removed`: “Remover” takes the logo off at once. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('press Remover', async ({ page }) => {
      await page.getByRole('button', { name: 'Remover', exact: true }).click();
      await toastCame(page, 'Logo removido');
    }),
  ],
});
