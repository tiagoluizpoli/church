import { defineJourney, navigate } from '@/journey';

/** Leaf `answer-availability.no-church`: a User with no Church is sent to the no-access page. */
export default defineJourney({
  persona: 'no-church',
  steps: [navigate('/app/availability')],
});
