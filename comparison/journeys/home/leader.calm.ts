import {
  fillFocusSchedule,
  keepOpenSwapRequests,
  publishFocusSchedule,
  waitForOutbox,
} from '../_lib/scheduling';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `home.leader.calm`: Kids's focus Schedule filled and published and its
 * open Swap requests kept: no Schedule needs Otávio.
 */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('fill and publish Kids and keep its Swap requests', async (context) => {
      await context.signIn('church-owner');
      await fillFocusSchedule(context, 'Kids');
      await publishFocusSchedule(context, 'Kids');
      await keepOpenSwapRequests(context, 'Kids');
      await waitForOutbox(context);
      await context.signIn('leader');
      await context.open('/app');
    }),
  ],
});
