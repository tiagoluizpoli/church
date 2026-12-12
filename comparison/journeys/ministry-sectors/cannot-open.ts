import { SEED_MINISTRY } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `ministry-sectors.cannot-open`: a leader of Kids opens Intercessão's Estrutura. */
export default defineJourney({
  persona: 'leader',
  steps: [
    navigate(
      `/app/ministries/${SEED_MINISTRY.intercessao}/operational`,
      "open Intercessão's Estrutura link",
    ),
  ],
});
