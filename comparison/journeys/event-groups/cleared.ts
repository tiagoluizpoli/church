import { saveGroups, toastsGone } from '../_planning/helpers';
import { chooseMode, GROUPS, openEventGroups, pressSave } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `event-groups.cleared`: back to one list, confirmed. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openEventGroups((context, kids) => saveGroups(context, kids, GROUPS)),
    chooseMode('Uma lista só'),
    pressSave('confirm'),
    act('press Apagar grupos e salvar', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Apagar grupos e salvar' })
        .click();
      await page.getByText('Grupos salvos.').first().waitFor();
    }),
    toastsGone(),
  ],
});
