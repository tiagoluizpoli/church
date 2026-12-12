import { modal, openBoard } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.suggest.all-excluded`: with every pick left out, the apply button is disabled. */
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
    act('leave every pick out', async ({ page }) => {
      const picks = modal(page, 'Sugestão de escalas').getByRole('checkbox', {
        checked: true,
      });
      while ((await picks.count()) > 0) await picks.first().click();
    }),
  ],
});
