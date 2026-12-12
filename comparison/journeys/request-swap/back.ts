import { shiftPath } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `request-swap.back`: "Voltar" from the confirmation keeps the reason. */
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
    act('write a reason', ({ page }) =>
      page
        .getByRole('dialog')
        .getByRole('textbox')
        .fill('Vou viajar com a família nesse fim de semana.'),
    ),
    act('press Continuar', ({ page }) =>
      page.getByRole('button', { name: 'Continuar' }).click(),
    ),
    act('press Voltar', async ({ page }) => {
      await page.getByRole('button', { name: 'Voltar' }).click();
      await page.getByRole('dialog').getByRole('textbox').waitFor();
    }),
  ],
});
