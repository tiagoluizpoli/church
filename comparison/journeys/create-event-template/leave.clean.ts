import { templateDialog } from '../_planning/helpers';
import { newTemplate } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `create-event-template.leave.clean`: Cancelar with nothing changed. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...newTemplate,
    act('press Cancelar', async ({ page }) => {
      await page.getByTestId('cancel-template-button').click();
      await templateDialog(page).waitFor({ state: 'detached' });
      await page.waitForURL((url) => url.pathname.endsWith('/event-templates'));
    }),
  ],
});
