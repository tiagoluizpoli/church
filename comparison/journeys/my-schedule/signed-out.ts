import { emailOf, signInThroughForm } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `my-schedule.signed-out`: sent to sign in, then back to Minha escala. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/app/my-schedule', 'open Minha escala'),
    act('sign in as the Volunteer', async ({ page }) => {
      await signInThroughForm(page, emailOf('volunteer'));
      await page.waitForURL((url) => url.pathname === '/app/my-schedule');
    }),
  ],
});
