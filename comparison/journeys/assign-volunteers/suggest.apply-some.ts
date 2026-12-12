import { modal, openBoard, toastCame, toastGone } from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `assign-volunteers.suggest.apply-some`: only the kept picks are added. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act("open Projeção's asking board", (ctx) =>
      openBoard(ctx, { ministry: 'Projeção', cycle: 'asking' }),
    ),
    act('press Sugerir escalas', async ({ page }) => {
      await page.getByRole('button', { name: 'Sugerir escalas' }).click();
      await modal(page, 'Sugestão de escalas').waitFor();
    }),
    act('leave the first pick out', ({ page }) =>
      modal(page, 'Sugestão de escalas').getByRole('checkbox').first().click(),
    ),
    act('apply the rest', async ({ page }) => {
      await modal(page, 'Sugestão de escalas')
        .getByRole('button', { name: /^Aplicar \d+ de \d+ atribuições$/ })
        .click();
      await toastCame(page, 'Atribuições adicionadas');
    }),
    wait('the toast closes', ({ page }) =>
      toastGone(page, 'Atribuições adicionadas'),
    ),
  ],
});
