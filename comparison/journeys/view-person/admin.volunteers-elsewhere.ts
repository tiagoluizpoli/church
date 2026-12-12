import { openPerson } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `view-person.admin.volunteers-elsewhere`: Vitória Ribeiro volunteers in Igreja Colheita. */
export default defineJourney({
  persona: 'church-admin',
  steps: [openPerson('Vitória Ribeiro')],
});
