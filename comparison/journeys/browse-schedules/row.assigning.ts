import { fillSchedule, markEndedCycles } from '../_lib/schedules';
import { openList } from './_list';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.row.assigning`: Kids Fevereiro 2027 with placements reads "Escalando". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    markEndedCycles('church-owner'),
    act('place Volunteers on Kids Fevereiro 2027', (context) =>
      fillSchedule(context, { ministry: 'Kids', cycle: 'Fevereiro 2027' }),
    ),
    openList(),
  ],
});
