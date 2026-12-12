import {
  fillSchedule,
  publishSchedule,
  removeFirstAssignment,
} from '../_lib/schedules';
import { waitForOutbox } from '../_lib/scheduling';
import { askRafael, FOCUS_CYCLE, openCheck, openFold } from './_setup';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `answer-availability.pending.after-publish`: Estacionamento asks
 * Rafael, then publishes Fevereiro 2027 with one spot left open, before he
 * answers.
 */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act(
      'Estacionamento asks Rafael, then publishes with one spot open',
      async (context) => {
        await askRafael(context, { ministry: 'Estacionamento' });
        await context.signIn('church-owner');
        const schedule = { ministry: 'Estacionamento', cycle: FOCUS_CYCLE };
        await fillSchedule(context, schedule);
        await removeFirstAssignment(context, schedule);
        await publishSchedule(context, schedule);
        await waitForOutbox(context);
        await context.signIn('volunteer');
        await openCheck(context, { ministry: 'Estacionamento' });
      },
    ),
    act('open the published days', ({ page }) =>
      openFold(page, /^Já publicad/),
    ),
  ],
});
