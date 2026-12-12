import { saveGroups, toastsGone } from '../_planning/helpers';
import { GROUPS, openEventGroups, pressSave } from './_open';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `event-groups.emptied`: delete every group and save. Since #1607 that
 * asks to go back to one list first, and the saved tab no longer counts as unsaved.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openEventGroups((context, kids) => saveGroups(context, kids, GROUPS)),
    act('delete both groups', async ({ page }) => {
      await page.getByRole('button', { name: 'Excluir Domingo' }).click();
      await page.getByRole('button', { name: 'Excluir Semana' }).click();
    }),
    pressSave('confirm'),
    act('press Apagar grupos e salvar', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Apagar grupos e salvar' })
        .click();
      await page.getByText('Grupos salvos.').first().waitFor();
      await page
        .getByRole('button', { name: 'Adicionar grupo' })
        .waitFor({ state: 'detached' });
    }),
    toastsGone(),
    act('go back, with no leave prompt', async ({ page }) => {
      await page.goBack();
      await page.waitForURL((url) => !url.pathname.endsWith('/event-groups'));
      await page
        .getByRole('link', { name: 'Grupos de eventos' })
        .first()
        .waitFor();
    }),
  ],
});
