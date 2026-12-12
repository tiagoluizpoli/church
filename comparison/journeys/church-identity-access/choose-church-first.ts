import { signInThroughForm } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `church-identity-access.choose-church-first`: with two Churches, choose one first. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    // Helena belongs to two Churches; signing in through the page selects none.
    navigate('/login', 'open the sign-in page'),
    act('sign in as Helena', async ({ page }) => {
      await signInThroughForm(page, 'helena.duarte@igreja-semente.test');
      await page.waitForURL((url) => url.pathname !== '/login');
    }),
    navigate('/app/church-identity', 'open Identidade da igreja'),
  ],
});
