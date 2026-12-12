import { SEED_MINISTRY, signInThroughFormStep } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `ministry-overview.signed-out`: sent to sign in, then back to the Ministry. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate(`/app/ministries/${SEED_MINISTRY.kids}`, "open Kids' link"),
    signInThroughFormStep('silvia.tavares@igreja-semente.test'),
  ],
});
