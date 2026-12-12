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

/** Leaf `review-cycle.sent.started`: the menus of an Event already running. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    setup(
      'create a Sent Cycle with a running Event',
      cycle,
      async (context) => (await sentWithEvents(context)).currentId,
    ),
    openCycle('open the Sent Cycle', cycle.get),
    act('open the running Event menu', ({ page }) =>
      openRowMenu(page, 'Dia de oração'),
    ),
    act('close the menu and expand it', async ({ page }) => {
      await page.keyboard.press('Escape');
      await page.getByRole('menu').waitFor({ state: 'detached' });
      await expandEvent(page, 'Dia de oração');
    }),
    act('open the menu of the block still to come', ({ page }) =>
      openRowMenu(page, 'Manhã'),
    ),
  ],
});
