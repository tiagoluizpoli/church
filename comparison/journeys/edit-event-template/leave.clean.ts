import { templateDialog } from '../_planning/helpers';
import { openTemplate } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-event-template.leave.clean`: Cancelar with nothing changed. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openTemplate('Culto de Quarta'),
    act('press Cancelar', async ({ page }) => {
      await page.getByTestId('cancel-template-button').click();
      await templateDialog(page).waitFor({ state: 'detached' });
      await page.waitForURL((url) => url.pathname.endsWith('/event-templates'));
    }),
  ],
});
