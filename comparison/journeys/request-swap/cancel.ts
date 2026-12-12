import { shiftPath } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `request-swap.cancel`: "Cancelar" closes the sheet and sends nothing. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('open the Shift page', async (ctx) => {
      await ctx.open(await shiftPath(ctx, { name: 'Rafael Moura' }));
      await ctx.page.getByRole('button', { name: 'Pedir troca' }).waitFor();
    }),
    act('press Pedir troca', async ({ page }) => {
      await page.getByRole('button', { name: 'Pedir troca' }).click();
      await page.getByRole('dialog').getByRole('textbox').waitFor();
    }),
    act('press Cancelar', async ({ page }) => {
      await page.getByRole('button', { name: 'Cancelar' }).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }),
  ],
});
