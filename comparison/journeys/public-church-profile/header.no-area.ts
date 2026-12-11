import { defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.header.no-area`: Igreja Colheita has no address: no place line. */
export default defineJourney({
  persona: 'member',
  steps: [navigate('/igreja-colheita', 'open Igreja Colheita’s page')],
});
