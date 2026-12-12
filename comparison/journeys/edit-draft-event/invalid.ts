import { typeTime } from '../_planning/helpers';
import { openDraftEvent } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-draft-event.invalid`: an end before the start, then a blank title. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDraftEvent('Vigília'),
    act('set the end before the start', ({ page }) =>
      typeTime(page.getByTestId('event-end-time'), '19:00'),
    ),
    act('clear the title', ({ page }) => page.getByLabel('Título').fill('')),
  ],
});
