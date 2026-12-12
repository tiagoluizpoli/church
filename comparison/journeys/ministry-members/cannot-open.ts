import { SEED_MINISTRY } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `ministry-members.cannot-open`: a Kids leader opens Intercessão's Membros. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    navigate(
      `/app/ministries/${SEED_MINISTRY.intercessao}/members`,
      "open Intercessão's Membros link",
    ),
  ],
});
