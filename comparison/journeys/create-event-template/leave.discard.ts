import { templateDialog } from '../_planning/helpers';
import { leaveDirty } from './_leave';
import { act, defineJourney } from '@/journey';

/** Leaf `create-event-template.leave.discard`: "Descartar e sair" saves nothing. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...leaveDirty,
    act('press Descartar e sair', async ({ page }) => {
      await page
        .getByTestId('template-leave-dialog')
        .getByRole('button', { name: 'Descartar e sair' })
        .click();
      await templateDialog(page).waitFor({ state: 'detached' });
      await page.waitForURL((url) => url.pathname.endsWith('/event-templates'));
    }),
  ],
});
