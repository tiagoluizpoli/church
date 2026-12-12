import { newEventOn } from './_new';
import { act, defineJourney } from '@/journey';

/** Leaf `add-event.invalid.blank`: blank title, then a blank block label. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...newEventOn('draft'),
    act('fill the title', ({ page }) =>
      page.getByLabel('Título').fill('Retiro'),
    ),
    act('clear the block label', ({ page }) =>
      page.locator('#event-block-1-label-input').fill(''),
    ),
  ],
});
