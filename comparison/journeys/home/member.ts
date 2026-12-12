import { defineJourney, navigate } from '@/journey';

/** Leaf `home.member`: a plain Church Member's Home. */
export default defineJourney({
  persona: 'member',
  steps: [navigate('/app', 'open Home')],
});
