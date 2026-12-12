import { SEED_MINISTRY } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `rename-or-archive-ministry.cannot-open`: a Volunteer opens Kids' Configurações link. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    navigate(
      `/app/ministries/${SEED_MINISTRY.kids}/settings`,
      "open Kids' Configurações link",
    ),
  ],
});
