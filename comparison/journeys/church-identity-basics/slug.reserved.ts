import { fillField, openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-identity-basics.slug.reserved`: a link the app keeps for itself. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('Link da igreja', 'admin'),
    act('try to save', async ({ page }) => {
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await page
        .getByText('Esse link é reservado pelo app', { exact: false })
        .waitFor();
    }),
  ],
});
