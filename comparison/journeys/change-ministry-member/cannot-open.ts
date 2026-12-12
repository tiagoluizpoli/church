import { SEED_MINISTRY } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `change-ministry-member.cannot-open`: a Volunteer opens Kids' Membros. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    navigate(
      `/app/ministries/${SEED_MINISTRY.kids}/members`,
      "open Kids' Membros link",
    ),
  ],
});
