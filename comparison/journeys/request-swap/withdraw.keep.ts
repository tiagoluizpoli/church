import { modal, raiseSwap, shiftPath } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `request-swap.withdraw.keep`: "Manter pedido" closes the dialog and the request stays open. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('ask for a swap and open the Shift', async (ctx) => {
      await raiseSwap(ctx, { name: 'Rafael Moura' });
      await ctx.open(await shiftPath(ctx, { name: 'Rafael Moura' }));
      await ctx.page
        .getByRole('button', { name: 'Desistir do pedido' })
        .waitFor();
    }),
    act('press Desistir do pedido', async ({ page }) => {
      await page.getByRole('button', { name: 'Desistir do pedido' }).click();
      await modal(page, 'Desistir do pedido de troca?').waitFor();
    }),
    act('press Manter pedido', async ({ page }) => {
      await page.getByRole('button', { name: 'Manter pedido' }).click();
      await modal(page, 'Desistir do pedido de troca?').waitFor({
        state: 'detached',
      });
    }),
  ],
});
