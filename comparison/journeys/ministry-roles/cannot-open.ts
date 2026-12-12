import { SEED_MINISTRY } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `ministry-roles.cannot-open`: a Volunteer opens Kids' Estrutura. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    navigate(
      `/app/ministries/${SEED_MINISTRY.kids}/operational`,
      "open Kids' Estrutura link",
    ),
  ],
});
