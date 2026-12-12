import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-overview.configured`: Kids has Sectors and Roles: no guide. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [openMinistry('Kids')],
});
