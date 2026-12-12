import { openDecember, openRow, tickServes } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.no-catalog`: Recepção has no Sectors; ticking Serve says so. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    ...openDecember('church-admin', 'Recepção'),
    act('open the first block', ({ page }) => openRow(page, 'Não atende')),
    act('tick Serve neste horário', ({ page }) => tickServes(page)),
  ],
});
