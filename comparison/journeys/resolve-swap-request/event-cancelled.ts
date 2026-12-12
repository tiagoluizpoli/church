import { cancelFirstEvent, openBoard } from '../_schedules';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `resolve-swap-request.event-cancelled`: cancelling the Event closes the requests on it. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act("cancel the published Cycle's first Event", (ctx) =>
      cancelFirstEvent(ctx, 'published'),
    ),
    signInAs('leader'),
    act('open the published board', (ctx) =>
      openBoard(ctx, { cycle: 'published' }),
    ),
  ],
});
