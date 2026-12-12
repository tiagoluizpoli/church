import { saveGroups } from '../_planning/helpers';
import { chooseMode, GROUPS, openEventGroups, pressSave } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `event-groups.clear-cancelled`: back to one list, then "Continuar editando". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openEventGroups((context, kids) => saveGroups(context, kids, GROUPS)),
    chooseMode('Uma lista só'),
    pressSave('confirm'),
    act('press Continuar editando', async ({ page }) => {
      await page.getByRole('button', { name: 'Continuar editando' }).click();
      await page.getByRole('alertdialog').waitFor({ state: 'detached' });
    }),
  ],
});
