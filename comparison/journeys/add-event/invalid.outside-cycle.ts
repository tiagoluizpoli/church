import { ahead, pickDate } from '../_planning/helpers';
import { newEventOn } from './_new';
import { act, defineJourney } from '@/journey';

/** Leaf `add-event.invalid.outside-cycle`: the Event starts after the Cycle's last day. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...newEventOn('draft'),
    act('fill the title and a day after the Cycle', async ({ page }) => {
      await page.getByLabel('Título').fill('Retiro');
      await pickDate(page, page.getByTestId('event-start-date'), ahead(40));
      await pickDate(page, page.getByTestId('event-end-date'), ahead(40));
    }),
  ],
});
