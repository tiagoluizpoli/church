import { defineJourney, navigate } from '@/journey';

/** Leaf `browse-ministries.no-access`: a plain Church Member is refused. */
export default defineJourney({
  persona: 'member',
  steps: [navigate('/app/ministries')],
});
