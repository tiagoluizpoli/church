import { typeTime } from '../_planning/helpers';
import { newEventOn } from './_new';
import { act, defineJourney } from '@/journey';

/** Leaf `add-event.invalid.end-before-start`: the end is before the start. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...newEventOn('draft'),
    act('fill the title and an earlier end', async ({ page }) => {
      await page.getByLabel('Título').fill('Retiro');
      await typeTime(page.getByTestId('event-end-time'), '18:00');
    }),
  ],
});
