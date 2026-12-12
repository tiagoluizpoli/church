import { templateDialog } from '../_planning/helpers';
import { openTemplate } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-event-template.leave-dirty`: leaving with a changed name asks first. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openTemplate('Culto de Quarta'),
    act('change the name', ({ page }) =>
      templateDialog(page)
        .getByTestId('template-name-input')
        .fill('Culto de quarta-feira'),
    ),
    act('press Cancelar', async ({ page }) => {
      await page.getByTestId('cancel-template-button').click();
      await page.getByTestId('template-leave-dialog').waitFor();
    }),
  ],
});
