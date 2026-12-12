import { templateDialog } from '../_planning/helpers';
import { newTemplate } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `create-event-template.incomplete`: a name but no block details. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...newTemplate,
    act('type only a name', ({ page }) =>
      templateDialog(page).getByTestId('template-name-input').fill('Encontro'),
    ),
  ],
});
