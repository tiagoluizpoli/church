import { defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.events.not-shown`: hidden, draft, unsent and private Events never show. */
export default defineJourney({
  persona: 'signed-out',
  steps: [navigate('/igreja-semente', 'open Igreja Semente’s page')],
});
