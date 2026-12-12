import {
  fillSchedule,
  markAssignedUnavailable,
  markEndedCycles,
} from '../_lib/schedules';
import { openList, search } from './_list';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `browse-schedules.row.late-marks`: a placed Volunteer marks themselves unavailable after. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    markEndedCycles('church-owner'),
    act(
      'place Volunteers on Kids Fevereiro 2027; one marks unavailable',
      async (context) => {
        const schedule = { ministry: 'Kids', cycle: 'Fevereiro 2027' };
        await fillSchedule(context, { ...schedule });
        await markAssignedUnavailable(context, schedule);
      },
    ),
    signInAs('church-owner'),
    openList(),
    act('search Kids', ({ page }) => search(page, 'Kids')),
  ],
});
