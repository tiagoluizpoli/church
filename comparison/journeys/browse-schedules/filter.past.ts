import { markEndedCycles } from '../_lib/schedules';
import { openList, pickListFilter } from './_list';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.filter.past`: Passados shows past Cycles; Todos lists them after the current. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    markEndedCycles('church-owner'),
    openList(),
    act('switch Período to Passados', ({ page }) =>
      pickListFilter(page, 'Período', 'Passados'),
    ),
    act('switch Período to Todos', ({ page }) =>
      pickListFilter(page, 'Período', 'Todos'),
    ),
  ],
});
