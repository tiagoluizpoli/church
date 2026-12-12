import { signInWithForm } from '../_planning/helpers';
import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `planning-access.choose-church`: someone in two Churches signs in from
 * a planning link, with no Church chosen yet.
 */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/app/cycles'),
    act('sign in as Helena', ({ page }) =>
      signInWithForm(page, 'helena.duarte@igreja-semente.test'),
    ),
  ],
});
