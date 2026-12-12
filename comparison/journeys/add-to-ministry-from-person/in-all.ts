import { openPerson } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `add-to-ministry-from-person.in-all`: a Kids leader looks at a Kids Volunteer. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [openPerson('Beatriz Ferreira')],
});
