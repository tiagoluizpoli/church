import { fillSchedule, publishSchedule } from '../_lib/schedules';
import { waitForOutbox } from '../_lib/scheduling';
import {
  choose,
  chooseLayout,
  emptyFirstShift,
  openBoard,
  openExport,
} from './_export';
import { act, defineJourney } from '@/journey';

const SCHEDULE = { ministry: 'Estacionamento', cycle: 'Fevereiro 2027' };

/**
 * Leaf `export-schedule.published.empty-block`: Estacionamento publishes
 * Fevereiro 2027 with nobody on its earliest Shift; the block is a strip in
 * the images and missing in Excel.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('publish with the earliest Shift empty', async (context) => {
      await fillSchedule(context, SCHEDULE);
      await emptyFirstShift(context, SCHEDULE);
      await publishSchedule(context, SCHEDULE);
      await waitForOutbox(context);
      await openBoard(context, SCHEDULE);
    }),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Cartões para celular', ({ page }) =>
      chooseLayout(page, 'Cartões para celular'),
    ),
    act('choose Excel', ({ page }) => choose(page, 'Arquivo', /^Excel/)),
  ],
});
