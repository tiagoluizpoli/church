import { markEndedCycles, sendCurrentCycle } from '../_lib/schedules';
import { openList } from './_list';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.row.to-prepare`: a newly sent Cycle's rows read "A preparar". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    markEndedCycles('church-owner'),
    act('send a Cycle for this month', async (context) => {
      await sendCurrentCycle(context);
    }),
    openList(),
  ],
});
