import { SEED_MEMBER } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `change-ministry-level-from-person.no-access`: a plain Church Member is refused. */
export default defineJourney({
  persona: 'member',
  steps: [
    navigate(
      `/app/people/${SEED_MEMBER.beatriz}`,
      "open Beatriz Ferreira's link",
    ),
  ],
});
