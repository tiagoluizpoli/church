import {
  chooseMenuItem,
  templateDialog,
  toastsGone,
} from '../_planning/helpers';
import { openTemplate } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-event-template.collision-gone`: Culto de Domingo moved to Saturday loses its Precedence. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openTemplate('Culto de Domingo'),
    act('move it to Saturday', async ({ page }) => {
      await templateDialog(page)
        .getByTestId('template-weekday-toggle-6')
        .click();
      await templateDialog(page)
        .getByTestId('template-weekday-toggle-0')
        .click();
    }),
    // Its third block card overlaps the dialog footer, so a pointer click on
    // Salvar alterações never lands (both sides); a keyboard press does.
    act('press Salvar alterações', async ({ page }) => {
      await templateDialog(page)
        .getByRole('button', { name: 'Salvar alterações' })
        .press('Enter');
      await page.waitForURL((url) => url.pathname.endsWith('/event-templates'));
      await templateDialog(page).waitFor({ state: 'detached' });
    }),
    toastsGone(),
    act('open its Prioridades', async ({ page }) => {
      await chooseMenuItem(page, 'Culto de Domingo', 'Prioridades');
      await page.getByTestId('template-precedences-dialog').waitFor();
      await page
        .getByTestId('template-precedences-empty')
        .or(page.getByTestId('template-precedence-row').first())
        .waitFor();
    }),
  ],
});
