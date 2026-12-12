import { emailOf, signInThroughForm } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `home.signed-out`: signed out, Home asks to sign in and lands on Home after. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/app', 'open Home'),
    act('sign in as the Volunteer', async ({ page }) => {
      await signInThroughForm(page, emailOf('volunteer'));
      await page.waitForURL((url) => url.pathname === '/app');
    }),
  ],
});
