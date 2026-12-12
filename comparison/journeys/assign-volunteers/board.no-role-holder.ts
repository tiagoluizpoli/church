import { needRole, openBoard, sendJourneyCycle } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.board.no-role-holder`: Kids needs a Recreador nobody is qualified for. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('give Kids a Recreador place on Wednesdays', async (ctx) => {
      await needRole(ctx, { ministry: 'Kids', role: 'Recreador' });
      await sendJourneyCycle(ctx, { month: 'next-free' });
    }),
    act("open Kids' board", async (ctx) => {
      await openBoard(ctx, { cycle: 'journey' });
      await ctx.page
        .getByText('Ninguém possui a função Recreador')
        .first()
        .waitFor();
    }),
    act('open the list filter', ({ page }) =>
      page
        .getByRole('button', { name: 'Filtrar e agrupar voluntários' })
        .click(),
    ),
    act('filter the list by Recreador', async ({ page }) => {
      await page.getByRole('menuitemradio', { name: 'Recreador' }).click();
      await page.keyboard.press('Escape');
      await page
        .getByText('Nenhum voluntário é qualificado para Recreador.')
        .first()
        .waitFor();
    }),
  ],
});
