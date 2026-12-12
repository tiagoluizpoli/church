import { defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.unknown`: no Church has or had this link. */
export default defineJourney({
  persona: 'no-church',
  steps: [navigate('/igreja-inexistente', 'open /igreja-inexistente')],
});
