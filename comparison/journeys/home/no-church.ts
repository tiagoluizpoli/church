import { defineJourney, navigate } from '@/journey';

/** Leaf `home.no-church`: a person with no Church is sent to the no-access page. */
export default defineJourney({
  persona: 'no-church',
  steps: [navigate('/app', 'open Home')],
});
