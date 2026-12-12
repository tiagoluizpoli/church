import { defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.no-church`: sent to the page about having no Church. */
export default defineJourney({
  persona: 'no-church',
  steps: [navigate('/app/people')],
});
