import { UNKNOWN_ID } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `view-person.not-found`: a link that names no Church Member. */
export default defineJourney({
  persona: 'church-admin',
  steps: [navigate(`/app/people/${UNKNOWN_ID}`, 'open a wrong person link')],
});
