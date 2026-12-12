import { openSentEvent } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-sent-event-details.blank-title`: a blank title keeps Save disabled. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openSentEvent('conferencia'),
    act('clear the title', ({ page }) => page.getByLabel('Título').fill('')),
  ],
});
