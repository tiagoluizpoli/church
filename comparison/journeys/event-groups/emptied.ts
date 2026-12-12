import { saveGroups, toastsGone } from '../_planning/helpers';
import { GROUPS, goBack, openEventGroups, pressSave } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `event-groups.emptied`: delete every group and save, then try to leave. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openEventGroups((context, kids) => saveGroups(context, kids, GROUPS)),
    act('delete both groups', async ({ page }) => {
      await page.getByRole('button', { name: 'Excluir Domingo' }).click();
      await page.getByRole('button', { name: 'Excluir Semana' }).click();
    }),
    pressSave('saved'),
    toastsGone(),
    goBack(),
  ],
});
