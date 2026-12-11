import {
  contactRow,
  openIdentity,
  openPublicPage,
  saveChanges,
} from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-contacts.made-public`: “Tornar público” after the LGPD warning. */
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
    act('press Tornar público', async ({ page }) => {
      await page.getByRole('button', { name: 'Tornar público' }).click();
      await page.getByRole('alertdialog').waitFor({ state: 'detached' });
    }),
    saveChanges(),
    openPublicPage(),
  ],
});
