import { SEED_MEMBER, signInThroughFormStep } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `view-person.signed-out`: sent to sign in, then back to the person. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate(
      `/app/people/${SEED_MEMBER.beatriz}`,
      "open Beatriz Ferreira's link",
    ),
    signInThroughFormStep('silvia.tavares@igreja-semente.test'),
  ],
});
