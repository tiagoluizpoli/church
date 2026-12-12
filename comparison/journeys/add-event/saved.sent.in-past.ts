import { toastsGone, typeTime } from '../_planning/helpers';
import { newEventOn, saveEvent } from './_new';
import { act, defineJourney } from '@/journey';

/** Leaf `add-event.saved.sent.in-past`: an Event starting at midnight today, already begun. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...newEventOn('current'),
    act('fill the title and an early start', async ({ page }) => {
      await page.getByLabel('Título').fill('Madrugada de oração');
      await typeTime(page.getByTestId('event-start-time'), '00:00');
      await typeTime(page.getByTestId('event-end-time'), '00:30');
    }),
    act('press Salvar evento', saveEvent),
    toastsGone(),
  ],
});
