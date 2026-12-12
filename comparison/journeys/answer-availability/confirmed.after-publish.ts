import {
  fillSchedule,
  publishSchedule,
  removeFirstAssignment,
} from '../_lib/schedules';
import { waitForOutbox } from '../_lib/scheduling';
import { FOCUS_CYCLE, openCheck } from './_setup';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `answer-availability.confirmed.after-publish`: Kids publishes
 * Fevereiro 2027, one spot left open, after Rafael answered.
 */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('Kids publishes with one spot open', async (context) => {
      await context.signIn('church-owner');
      const schedule = { ministry: 'Kids', cycle: FOCUS_CYCLE };
      await fillSchedule(context, schedule);
      await removeFirstAssignment(context, schedule);
      await publishSchedule(context, schedule);
      await waitForOutbox(context);
      await context.signIn('volunteer');
      await openCheck(context, { ministry: 'Kids' });
    }),
  ],
});
