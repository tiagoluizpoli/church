import { fillCycleForm } from '../_planning/helpers';
import { openNewCycle } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `create-cycle.own.name-too-long`: a 256-character name. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openNewCycle,
    act('type a 256-character name', ({ page }) =>
      fillCycleForm(page, { name: 'a'.repeat(256) }),
    ),
  ],
});
