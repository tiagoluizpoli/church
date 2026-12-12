import {
  fillSchedule,
  markEndedCycles,
  publishSchedule,
  removeFirstAssignment,
} from '../_lib/schedules';
import { waitForOutbox } from '../_lib/scheduling';
import { openList, search } from './_list';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.row.published-unsent`: a Volunteer taken off after publishing, not told yet. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    markEndedCycles('church-owner'),
    act(
      'publish Estacionamento Fevereiro 2027, then take one person off',
      async (context) => {
        const schedule = {
          ministry: 'Estacionamento',
          cycle: 'Fevereiro 2027',
        };
        await fillSchedule(context, schedule);
        await publishSchedule(context, schedule);
        await waitForOutbox(context);
        await removeFirstAssignment(context, schedule);
      },
    ),
    openList(),
    act('search Estacionamento', ({ page }) => search(page, 'Estacionamento')),
  ],
});
