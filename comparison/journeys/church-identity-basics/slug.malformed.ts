import { fillField, openIdentity } from '../_shared/identity';
import { act, defineJourney } from '@/journey';

/** Leaf `church-identity-basics.slug.malformed`: a too-short link, then bad characters. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openIdentity(),
    fillField('Link da igreja', 'ab'),
    fillField('Link da igreja', 'Igreja_Semente-'),
    act('try to save', async ({ page }) => {
      await page.getByRole('button', { name: 'Salvar alterações' }).click();
      await page
        .getByText('Use só letras minúsculas', { exact: false })
        .waitFor();
    }),
  ],
});
