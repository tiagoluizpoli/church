import { SEED_MEMBER } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `view-person.no-access`: a Volunteer is refused a person's page. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    navigate(
      `/app/people/${SEED_MEMBER.beatriz}`,
      "open Beatriz Ferreira's link",
    ),
  ],
});
