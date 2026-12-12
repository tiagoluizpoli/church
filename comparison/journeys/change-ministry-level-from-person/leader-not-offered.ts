import { openMinistryRowMenu, openPerson } from '../_people';
import { act, defineJourney } from '@/journey';

/** Leaf `change-ministry-level-from-person.leader-not-offered`: no level change for a leader. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openPerson('Beatriz Ferreira'),
    act("open Beatriz Ferreira's Kids menu", ({ page }) =>
      openMinistryRowMenu(page, 'Kids'),
    ),
  ],
});
