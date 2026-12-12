import { fillCycleForm } from '../_planning/helpers';
import { openNewCycle } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `create-cycle.own.incomplete`: the name is blank. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openNewCycle,
    act('clear the name', ({ page }) => fillCycleForm(page, { name: '' })),
  ],
});
