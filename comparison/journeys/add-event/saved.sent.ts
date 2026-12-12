import { ahead, pickDate, toastsGone } from '../_planning/helpers';
import { newEventOn, saveEvent } from './_new';
import { act, defineJourney } from '@/journey';

/** Leaf `add-event.saved.sent`: a future Event added to a Sent Cycle. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...newEventOn('sent'),
    act('fill the title and day', async ({ page }) => {
      await page.getByLabel('Título').fill('Noite de louvor');
      await pickDate(page, page.getByTestId('event-start-date'), ahead(4));
      await pickDate(page, page.getByTestId('event-end-date'), ahead(4));
    }),
    act('press Salvar evento', saveEvent),
    toastsGone(),
  ],
});
