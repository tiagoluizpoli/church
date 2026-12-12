import {
  answerSwap,
  raiseSwap,
  shiftPath,
  undoWindowsOver,
} from '../_schedules';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `request-swap.kept.ask-again`: a new request notes the earlier one was kept. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('ask for a swap', (ctx) => raiseSwap(ctx, { name: 'Rafael Moura' })),
    signInAs('leader'),
    act('the leader keeps Rafael Moura on', async (ctx) => {
      await answerSwap(ctx, { name: 'Rafael Moura', answer: 'keep' });
      await undoWindowsOver(ctx);
    }),
    signInAs('volunteer'),
    act('open the Shift page', async (ctx) => {
      await ctx.open(await shiftPath(ctx, { name: 'Rafael Moura' }));
      await ctx.page.getByText('Mantido').first().waitFor();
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
    act('press Enviar pedido', async ({ page }) => {
      await page.getByRole('button', { name: 'Enviar pedido' }).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
      await page.getByText(/Seu pedido anterior foi mantido/).waitFor();
    }),
  ],
});
