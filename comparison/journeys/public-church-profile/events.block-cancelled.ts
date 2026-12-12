import { defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.events.block-cancelled`: a cancelled time block carries “Cancelado”. */
export default defineJourney({
  persona: 'no-church',
  steps: [navigate('/igreja-semente', 'open Igreja Semente’s page')],
});
