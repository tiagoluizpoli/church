import { markEndedCycles } from '../_lib/schedules';
import { openList, pickListFilter } from './_list';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.filter.attention`: unpublished serving rows and Swap requests stay. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    markEndedCycles('church-owner'),
    openList(),
    act('pick Precisa de atenção', ({ page }) =>
      pickListFilter(page, 'Situação', 'Precisa de atenção'),
    ),
  ],
});
