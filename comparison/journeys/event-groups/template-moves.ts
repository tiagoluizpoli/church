import { saveGroups, toastsGone } from '../_planning/helpers';
import { GROUPS, openEventGroups, pressSave } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `event-groups.template-moves`: Culto de Domingo moved from Domingo to Semana. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openEventGroups((context, kids) => saveGroups(context, kids, GROUPS)),
    act('open Semana Adicionar modelo de evento', async ({ page }) => {
      await page
        .getByRole('group', { name: 'Semana' })
        .getByRole('combobox', { name: 'Adicionar modelo de evento' })
        .click();
      await page
        .getByRole('option', { name: 'Culto de Domingo (sai de Domingo)' })
        .waitFor();
    }),
    act('pick Culto de Domingo (sai de Domingo)', ({ page }) =>
      page
        .getByRole('option', { name: 'Culto de Domingo (sai de Domingo)' })
        .click(),
    ),
    pressSave('saved'),
    toastsGone(),
  ],
});
