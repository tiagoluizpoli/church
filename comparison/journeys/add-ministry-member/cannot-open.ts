import { SEED_MINISTRY } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `add-ministry-member.cannot-open`: a plain Church Member opens Kids' Membros. */
export default defineJourney({
  persona: 'member',
  steps: [
    navigate(
      `/app/ministries/${SEED_MINISTRY.kids}/members`,
      "open Kids' Membros link",
    ),
  ],
});
