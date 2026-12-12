import { chooseMode, goBack, openEventGroups } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `event-groups.leave-stay`: unsaved change, browser Back, "Continuar editando". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openEventGroups(),
    chooseMode('Separar em grupos'),
    goBack(),
    act('press Continuar editando', async ({ page }) => {
      await page.getByRole('button', { name: 'Continuar editando' }).click();
      await page.getByRole('alertdialog').waitFor({ state: 'detached' });
    }),
  ],
});
