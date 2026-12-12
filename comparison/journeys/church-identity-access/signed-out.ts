import { signInThroughForm } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `church-identity-access.signed-out`: sent to sign in, then back to the screen. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/app/church-identity', 'open Identidade da igreja signed out'),
    act('sign in as Sílvia, who has one Church', async ({ page }) => {
      await signInThroughForm(page, 'silvia.tavares@igreja-semente.test');
      await page.waitForURL((url) => url.pathname === '/app/church-identity');
    }),
  ],
});
