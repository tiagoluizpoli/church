import { SEED_MEMBER } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `view-person.no-church`: sent to the page about having no Church. */
export default defineJourney({
  persona: 'no-church',
  steps: [
    navigate(
      `/app/people/${SEED_MEMBER.beatriz}`,
      "open Beatriz Ferreira's link",
    ),
  ],
});
