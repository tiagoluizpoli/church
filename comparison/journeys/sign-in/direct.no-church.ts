import { emailOf, signInThroughForm } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `sign-in.direct.no-church`: a person with no Church lands on "Sem acesso à Igreja". */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/login'),
    act('sign in with no Church', ({ page }) =>
      signInThroughForm(page, emailOf('no-church')),
    ),
  ],
});
