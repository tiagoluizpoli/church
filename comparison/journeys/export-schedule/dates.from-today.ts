import { CURRENT_CYCLE, sendCurrentCycle } from '../_lib/schedules';
import { waitForOutbox } from '../_lib/scheduling';
import { choose, openBoard, openExport } from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.dates.from-today`: a Cycle holding today, exported from today on. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('the owner sends a Cycle holding today', async (context) => {
      await context.signIn('church-owner');
      await sendCurrentCycle(context);
      await waitForOutbox(context);
      await context.signIn('leader');
      await openBoard(context, { ministry: 'Kids', cycle: CURRENT_CYCLE });
    }),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose De hoje em diante', ({ page }) =>
      choose(page, 'Datas', 'De hoje em diante'),
    ),
  ],
});
