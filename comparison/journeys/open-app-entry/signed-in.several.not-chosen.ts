import { emailOf, signInThroughForm } from '../_lib/access';
import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `open-app-entry.signed-in.several.not-chosen`: a person in two
 * Churches who has not chosen one since signing in lands in the lobby.
 */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/login'),
    act('sign in as the Church owner', ({ page }) =>
      signInThroughForm(page, emailOf('church-owner')),
    ),
    navigate('/app', 'open the app'),
  ],
});
