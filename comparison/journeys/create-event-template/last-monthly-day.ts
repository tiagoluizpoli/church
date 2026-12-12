import { templateDialog } from '../_planning/helpers';
import { newTemplate } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `create-event-template.last-monthly-day`: a monthly template's only day. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...newTemplate,
    act('choose Todo mês', async ({ page }) => {
      await templateDialog(page)
        .getByTestId('template-recurrence-kind')
        .click();
      await page.getByTestId('template-recurrence-kind-monthly').click();
      await templateDialog(page)
        .getByTestId('template-recurrence-add-entry')
        .waitFor();
    }),
  ],
});
