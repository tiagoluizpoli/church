import { contactRow, openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.kept-private`: “Manter privado” keeps the contact private. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    act('turn Público on for the pastor’s phone', async ({ page }) => {
      await contactRow(page, 3)
        .getByRole('switch', { name: 'Público' })
        .click();
      await page.getByRole('alertdialog').waitFor();
    }),
    act('press Manter privado', async ({ page }) => {
      await page.getByRole('button', { name: 'Manter privado' }).click();
      await page.getByRole('alertdialog').waitFor({ state: 'detached' });
    }),
  ],
});
