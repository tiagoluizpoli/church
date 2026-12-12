import { signInThroughFormStep } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.signed-out`: sent to sign in, then back to Pessoas. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/app/people'),
    // Sílvia has one Church, so she comes straight back to Pessoas.
    signInThroughFormStep('silvia.tavares@igreja-semente.test'),
  ],
});
