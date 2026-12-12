import { shiftPath } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `request-swap.reason-too-short`: under 10 characters, "Continuar" stays disabled with a hint. */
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
    act('write a short reason', async ({ page }) => {
      await page.getByRole('dialog').getByRole('textbox').fill('Viagem');
      await page.getByText(/faltam/).waitFor();
    }),
  ],
});
