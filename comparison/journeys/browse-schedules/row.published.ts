import {
  fillSchedule,
  markEndedCycles,
  publishSchedule,
} from '../_lib/schedules';
import { waitForOutbox } from '../_lib/scheduling';
import { openList, search } from './_list';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.row.published`: Estacionamento Fevereiro 2027 published, nothing left to send. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    markEndedCycles('church-owner'),
    act('fill and publish Estacionamento Fevereiro 2027', async (context) => {
      const schedule = { ministry: 'Estacionamento', cycle: 'Fevereiro 2027' };
      await fillSchedule(context, schedule);
      await publishSchedule(context, schedule);
      await waitForOutbox(context);
    }),
    openList(),
    act('search Estacionamento', ({ page }) => search(page, 'Estacionamento')),
  ],
});
