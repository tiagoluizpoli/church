import { markEndedCycles } from '../_lib/schedules';
import { openList, search } from './_list';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.row.published-swap-requests`: Kids Janeiro 2027 has open Swap requests. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    markEndedCycles('church-owner'),
    openList(),
    act('search Kids', ({ page }) => search(page, 'Kids')),
  ],
});
