import { SEED_MINISTRY, UNKNOWN_ID } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `ministry-overview.not-available`: another leader's Ministry, or an unknown one. */
export default defineJourney({
  persona: 'leader',
  steps: [
    navigate(
      `/app/ministries/${SEED_MINISTRY.intercessao}`,
      "open Intercessão's link",
    ),
    navigate(`/app/ministries/${UNKNOWN_ID}`, 'open an unknown Ministry link'),
  ],
});
