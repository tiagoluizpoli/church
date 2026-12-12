import {
  expandEvent,
  openCycle,
  openRowMenu,
  perSide,
  sentWithEvents,
  setup,
} from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

const cycle = perSide<string>();

/** Leaf `review-cycle.sent.block-menu.computer`: a block's ⋯ menu on a computer. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    setup(
      'create a Sent Cycle',
      cycle,
      async (context) => (await sentWithEvents(context)).cycleId,
    ),
    openCycle('open the Sent Cycle', cycle.get),
    act('expand Conferência', ({ page }) => expandEvent(page, 'Conferência')),
    act('open the Abertura menu', ({ page }) => openRowMenu(page, 'Abertura')),
  ],
});
