import {
  assignmentOf,
  cancelAndHideEvent,
  waitForOutbox,
} from '../_lib/scheduling';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `my-schedule.list.cancelled-hidden`: the Event of Otávio's next Shift is cancelled and hidden. */
export default defineJourney({
  persona: 'leader',
  steps: [
    navigate('/app/my-schedule', 'open Minha escala'),
    act(
      "the owner cancels and hides the next Shift's Event",
      async (context) => {
        const next = await assignmentOf(context, {
          email: 'otavio.guimaraes@igreja-semente.test',
        });
        await context.signIn('church-owner');
        await cancelAndHideEvent(context, {
          id: next.eventId,
          cycleId: next.cycleId,
        });
        await waitForOutbox(context);
        await context.signIn('leader');
        await context.open('/app/my-schedule');
      },
    ),
  ],
});
