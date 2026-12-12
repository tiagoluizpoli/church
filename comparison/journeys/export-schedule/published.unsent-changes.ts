import {
  fillSchedule,
  publishSchedule,
  removeFirstAssignment,
} from '../_lib/schedules';
import { waitForOutbox } from '../_lib/scheduling';
import { exportDialog, openBoard, openExport } from './_export';
import { act, defineJourney } from '@/journey';

const SCHEDULE = { ministry: 'Estacionamento', cycle: 'Fevereiro 2027' };

/** Leaf `export-schedule.published.unsent-changes`: someone taken off after publishing, not told yet. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('publish, then take one person off', async (context) => {
      await fillSchedule(context, SCHEDULE);
      await publishSchedule(context, SCHEDULE);
      await waitForOutbox(context);
      await removeFirstAssignment(context, SCHEDULE);
      await openBoard(context, SCHEDULE);
    }),
    act('press Exportar', async ({ page }) => {
      await openExport(page);
      await exportDialog(page)
        .getByText('Há mudanças ainda não enviadas aos voluntários')
        .waitFor();
    }),
  ],
});
