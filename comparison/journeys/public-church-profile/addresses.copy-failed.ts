import { holdToast } from '../_shared/public';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.addresses.copy-failed`: a plain-http page cannot copy. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/igreja-semente', 'open Igreja Semente’s page'),
    act('tap Copiar endereço on Templo', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Copiar endereço' })
        .first()
        .click();
      await holdToast(page, /^Não foi possível copiar/);
    }),
  ],
});
