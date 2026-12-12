import { defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.events.none`: nothing public is coming up at Igreja Colheita. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [navigate('/igreja-colheita', 'open Igreja Colheita’s page')],
});
