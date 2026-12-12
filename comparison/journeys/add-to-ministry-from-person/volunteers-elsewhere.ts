import { openPerson } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `add-to-ministry-from-person.volunteers-elsewhere`: no button for Vitória Ribeiro. */
export default defineJourney({
  persona: 'church-owner',
  steps: [openPerson('Vitória Ribeiro')],
});
