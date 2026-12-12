import { templateDialog } from '../_planning/helpers';
import { newTemplate } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `create-event-template.last-weekday`: unticking the only weekday. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...newTemplate,
    act('untick Sunday', ({ page }) =>
      templateDialog(page).getByTestId('template-weekday-toggle-0').click(),
    ),
  ],
});
