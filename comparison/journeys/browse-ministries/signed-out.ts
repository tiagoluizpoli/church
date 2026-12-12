import { signInThroughFormStep } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `browse-ministries.signed-out`: sent to sign in, then back to Ministérios. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/app/ministries'),
    signInThroughFormStep('silvia.tavares@igreja-semente.test'),
  ],
});
