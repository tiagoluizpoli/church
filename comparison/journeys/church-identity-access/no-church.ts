import { defineJourney, navigate } from '@/journey';

/** Leaf `church-identity-access.no-church`: sent to the no-access page. */
export default defineJourney({
  persona: 'no-church',
  steps: [navigate('/app/church-identity', 'open Identidade da igreja')],
});
