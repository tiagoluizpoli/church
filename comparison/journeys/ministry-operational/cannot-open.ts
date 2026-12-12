import { SEED_MINISTRY } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `ministry-operational.cannot-open`: a plain Church Member opens Kids' Estrutura. */
export default defineJourney({
  persona: 'member',
  steps: [
    navigate(
      `/app/ministries/${SEED_MINISTRY.kids}/operational`,
      "open Kids' Estrutura link",
    ),
  ],
});
