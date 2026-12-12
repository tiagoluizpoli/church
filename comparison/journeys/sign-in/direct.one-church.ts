import { emailOf, signInThroughForm } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `sign-in.direct.one-church`: a one-Church person lands on Home. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/login'),
    act('sign in as the Volunteer', ({ page }) =>
      signInThroughForm(page, emailOf('volunteer')),
    ),
  ],
});
