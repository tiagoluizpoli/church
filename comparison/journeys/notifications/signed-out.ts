import { emailOf, signInThroughForm } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `notifications.signed-out`: sent to sign in, then back to the Notifications page. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/app/notifications', 'open the Notifications page'),
    act('sign in as the Volunteer', async ({ page }) => {
      await signInThroughForm(page, emailOf('volunteer'));
      await page.waitForURL((url) => url.pathname === '/app/notifications');
    }),
  ],
});
