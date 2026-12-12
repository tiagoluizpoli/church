import { defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.leader.without-ministry-link`: a leader opens ministryId=none. */
export default defineJourney({
  persona: 'leader',
  steps: [navigate('/app/people?ministryId=none')],
});
