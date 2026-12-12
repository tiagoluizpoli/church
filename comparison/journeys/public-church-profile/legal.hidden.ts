import { defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.legal.hidden`: Igreja Colheita has no legal details. */
export default defineJourney({
  persona: 'leader',
  steps: [navigate('/igreja-colheita', 'open Igreja Colheita’s page')],
});
