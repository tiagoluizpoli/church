import { openPerson } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `edit-roles-from-person.leader.other-leader`: no ⋯ menu on another leader's row. */
export default defineJourney({
  persona: 'leader',
  steps: [openPerson('Natália Viana')],
});
