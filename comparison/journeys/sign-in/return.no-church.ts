import { emailOf, signInThroughForm } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `sign-in.return.no-church`: a link into a Church, signed in with no Church. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/app/people', 'open a link to Pessoas'),
    act('sign in with no Church', ({ page }) =>
      signInThroughForm(page, emailOf('no-church')),
    ),
  ],
});
