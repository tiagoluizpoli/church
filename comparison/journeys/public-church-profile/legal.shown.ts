import { defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.legal.shown`: Igreja Semente shows its legal details. */
export default defineJourney({
  persona: 'volunteer',
  steps: [navigate('/igreja-semente', 'open Igreja Semente’s page')],
});
