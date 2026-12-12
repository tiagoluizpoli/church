import { openList, search } from './_list';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.row.not-serving`: Recepção serves no time block, "Não serve neste Ciclo". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openList(),
    act('search Recepção', ({ page }) => search(page, 'Recepção')),
  ],
});
