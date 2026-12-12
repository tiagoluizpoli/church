import { toastsGone } from '../_planning/helpers';
import { openEventGroups, pressSave } from './_open';
import { defineJourney } from '@/journey';

/** Leaf `event-groups.single-kept`: save "Uma lista só" unchanged. */
export default defineJourney({
  persona: 'church-owner',
  steps: [...openEventGroups(), pressSave('saved'), toastsGone()],
});
