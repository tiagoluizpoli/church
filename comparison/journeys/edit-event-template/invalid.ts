import { templateDialog } from '../_planning/helpers';
import { openTemplate, pressSave } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-event-template.invalid`: renamed to a name another template has. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openTemplate('Culto de Quarta'),
    act('rename it Culto de Domingo', ({ page }) =>
      templateDialog(page)
        .getByTestId('template-name-input')
        .fill('Culto de Domingo'),
    ),
    pressSave('error'),
  ],
});
