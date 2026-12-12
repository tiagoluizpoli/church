import {
  cancelBlock,
  cancelEvent,
  expandEvent,
  openCycle,
  openRowMenu,
  perSide,
  sentWithEvents,
  setup,
} from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

const cycle = perSide<string>();

/** Leaf `review-cycle.sent.cancelled`: cancelled and hidden Events and blocks stay listed. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    setup('create a Sent Cycle with cancellations', cycle, async (context) => {
      const { cycleId, casais, conferencia } = await sentWithEvents(context);
      await cancelEvent(context, cycleId, casais.eventId, true);
      await cancelBlock(context, cycleId, conferencia, 0);
      return cycleId;
    }),
    openCycle('open the Sent Cycle', cycle.get),
    act('expand Conferência', ({ page }) => expandEvent(page, 'Conferência')),
    act('open the cancelled block menu', ({ page }) =>
      openRowMenu(page, 'Abertura'),
    ),
    act('open the hidden Event menu', async ({ page }) => {
      await page.keyboard.press('Escape');
      await page.getByRole('menu').waitFor({ state: 'detached' });
      await openRowMenu(page, 'Encontro de casais');
    }),
  ],
});
