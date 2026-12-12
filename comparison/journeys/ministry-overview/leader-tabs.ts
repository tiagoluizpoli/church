import { openMinistry } from '../_people';
import { defineJourney } from '@/journey';

/** Leaf `ministry-overview.leader-tabs`: the same header, no Configurações. */
export default defineJourney({
  persona: 'leader',
  steps: [openMinistry('Kids')],
});
