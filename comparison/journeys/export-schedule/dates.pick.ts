import { choose, openBoard, openExport, pickDay } from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.dates.pick`: "Escolher" with De 10 and Até 20 inside the Cycle. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the Kids · Janeiro 2027 board', (context) => openBoard(context)),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Escolher', ({ page }) => choose(page, 'Datas', 'Escolher')),
    act('pick De 10', ({ page }) => pickDay(page, 'De', 10)),
    act('pick Até 20', ({ page }) => pickDay(page, 'Até', 20)),
  ],
});
