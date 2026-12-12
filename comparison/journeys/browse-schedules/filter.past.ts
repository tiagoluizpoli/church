import { markEndedCycles } from '../_lib/schedules';
import { openList, pickFilter } from './_list';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.filter.past`: Passados shows past Cycles; Todos lists them after the current. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    markEndedCycles('church-owner'),
    openList(),
    act('switch Período to Passados', ({ page }) =>
      pickFilter(page, 'Período', 'Passados'),
    ),
    act('switch Período to Todos', ({ page }) =>
      pickFilter(page, 'Período', 'Todos'),
    ),
  ],
});
