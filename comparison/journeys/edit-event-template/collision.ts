import { templateDialog } from '../_planning/helpers';
import { openTemplate, pressSave } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-event-template.collision`: Culto de Quarta also on Sundays collides. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openTemplate('Culto de Quarta'),
    act('tick Sunday too', ({ page }) =>
      templateDialog(page).getByTestId('template-weekday-toggle-0').click(),
    ),
    pressSave('collision'),
  ],
});
