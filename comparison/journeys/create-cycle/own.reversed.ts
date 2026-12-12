import { day, fillCycleForm } from '../_planning/helpers';
import { openNewCycle } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `create-cycle.own.reversed`: the end day is before the start day. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openNewCycle,
    act('type a name and pick reversed days', ({ page }) =>
      fillCycleForm(page, {
        name: 'Ciclo invertido',
        startDate: day(30),
        endDate: day(20),
      }),
    ),
  ],
});
