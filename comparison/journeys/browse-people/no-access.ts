import { defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.no-access`: a Volunteer is told Pessoas is not for them. */
export default defineJourney({
  persona: 'volunteer',
  steps: [navigate('/app/people')],
});
