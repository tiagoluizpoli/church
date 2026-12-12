import { defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.not-a-link`: a link too short to be a Church’s. */
export default defineJourney({
  persona: 'signed-out',
  steps: [navigate('/ab', 'open /ab')],
});
