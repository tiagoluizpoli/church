import { cancelBlock, cancelEvent, expandEvent } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle(async (context, { cycleId, conferencia }) => {
  await cancelBlock(context, cycleId, conferencia, 0);
  await cancelEvent(context, cycleId, conferencia.eventId, true);
});

/** Leaf `show-hide-cancelled.block.parent-hidden`: the hidden Event's block has no toggle. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    act('expand Conferência', ({ page }) => expandEvent(page, 'Conferência')),
  ],
});
