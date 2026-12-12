import {
  openCycle,
  openRowMenu,
  perSide,
  sentWithEvents,
  setup,
} from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

const cycle = perSide<string>();

/** Leaf `review-cycle.sent.block-menu.phone`: a block's ⋯ menu on a phone card. */
export default defineJourney({
  persona: 'church-owner',
  viewport: 'phone',
  steps: [
    setup(
      'create a Sent Cycle',
      cycle,
      async (context) => (await sentWithEvents(context)).cycleId,
    ),
    openCycle('open the Sent Cycle', cycle.get),
    act('open the Abertura menu', ({ page }) =>
      openRowMenu(page, 'Conferência · Abertura'),
    ),
  ],
});
