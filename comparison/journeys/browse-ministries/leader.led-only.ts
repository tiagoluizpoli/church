import { defineJourney, navigate } from '@/journey';

/** Leaf `browse-ministries.leader.led-only`: a Kids leader sees only Kids. */
export default defineJourney({
  persona: 'leader',
  steps: [navigate('/app/ministries')],
});
