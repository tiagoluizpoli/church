import { holdToast } from '../_shared/public';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.addresses.copied`: the browser lets the page copy. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    // The harness origins are plain http, where browsers offer no clipboard: give the
    // page one that accepts, as a secure origin's would.
    act('use a browser that lets the page copy', async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          get: () => ({ writeText: () => Promise.resolve() }),
        });
      });
    }),
    navigate('/igreja-semente', 'open Igreja Semente’s page'),
    act('tap Copiar endereço on Templo', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Copiar endereço' })
        .first()
        .click();
      await holdToast(page, 'Endereço copiado');
    }),
  ],
});
