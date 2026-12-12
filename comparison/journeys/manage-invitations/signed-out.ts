import { fillSignIn } from '../_shared/sign-in';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `manage-invitations.signed-out`: sent to sign in, then back to Convites. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/app/people/invitations', 'open Convites signed out'),
    act('sign in as Sílvia, who has one Church', async ({ page }) => {
      await fillSignIn(page, 'silvia.tavares@igreja-semente.test');
      await page.waitForURL(
        (url) => url.pathname === '/app/people/invitations',
      );
    }),
  ],
});
