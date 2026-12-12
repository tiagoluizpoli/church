import { defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.programme.except`: Culto skips the 1st Sunday, when Santa Ceia replaces it. */
export default defineJourney({
  persona: 'signed-out',
  steps: [navigate('/igreja-semente', 'open Igreja Semente’s page')],
});
