import { emailOf, signInThroughForm } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `sign-in.return.outside-address`: a remembered address outside the app is ignored. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate(
      `/login?redirect=${encodeURIComponent('https://example.com/app')}`,
      'open sign-in remembering an outside address',
    ),
    act('sign in as the Volunteer', ({ page }) =>
      signInThroughForm(page, emailOf('volunteer')),
    ),
  ],
});
