import { openPerson } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `view-person.admin.plain-member`: Sílvia Tavares serves in no Ministry. */
export default defineJourney({
  persona: 'church-owner',
  steps: [openPerson('Sílvia Tavares')],
});
