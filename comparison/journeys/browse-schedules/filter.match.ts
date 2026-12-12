import { markEndedCycles } from '../_lib/schedules';
import { openList, pickListFilter, search } from './_list';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.filter.match`: search, Ministério and Situação narrow the rows, not the counts. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    markEndedCycles('church-owner'),
    openList(),
    act('search Fevereiro', ({ page }) => search(page, 'Fevereiro')),
    act('pick the Ministry Kids', ({ page }) =>
      pickListFilter(page, 'Ministério', 'Kids'),
    ),
    act('pick the Situação Consultando', ({ page }) =>
      pickListFilter(page, 'Situação', 'Consultando'),
    ),
  ],
});
