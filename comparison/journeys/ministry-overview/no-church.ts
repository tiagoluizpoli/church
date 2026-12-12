import { SEED_MINISTRY } from '../_people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `ministry-overview.no-church`: sent to the page about having no Church. */
export default defineJourney({
  persona: 'no-church',
  steps: [navigate(`/app/ministries/${SEED_MINISTRY.kids}`, "open Kids' link")],
});
