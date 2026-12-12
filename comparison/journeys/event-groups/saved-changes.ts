import { saveGroups, toastsGone } from '../_planning/helpers';
import { GROUPS, openEventGroups, pressSave } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `event-groups.saved-changes`: rename, reorder, remove a template, name the catch-all. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openEventGroups((context, kids) => saveGroups(context, kids, GROUPS)),
    act('rename Semana and move it up', async ({ page }) => {
      await page
        .getByRole('group', { name: 'Semana' })
        .getByLabel('Nome do grupo', { exact: true })
        .fill('Quarta');
      await page.getByRole('button', { name: 'Subir Quarta' }).click();
    }),
    act('take Santa Ceia out of Domingo', ({ page }) =>
      page
        .getByRole('button', {
          name: 'Tirar Santa Ceia (1º Domingo) de Domingo',
        })
        .click(),
    ),
    act('name the catch-all', ({ page }) =>
      page.getByLabel('Nome do grupo final').fill('Especiais'),
    ),
    pressSave('saved'),
    toastsGone(),
  ],
});
