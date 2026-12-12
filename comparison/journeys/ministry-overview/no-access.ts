import { SEED_MINISTRY } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `ministry-overview.no-access`: a Volunteer is refused the Ministry. */
export default defineJourney({
  persona: 'volunteer',
  steps: [navigate(`/app/ministries/${SEED_MINISTRY.kids}`, "open Kids' link")],
});
