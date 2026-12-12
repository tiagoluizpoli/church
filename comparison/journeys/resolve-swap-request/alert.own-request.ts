import { modal, notified, openBell, raiseSwap } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `resolve-swap-request.alert.own-request`: a leader asks for a swap and is alerted to it. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('ask for a swap on his own Shift', async (ctx) => {
      await raiseSwap(ctx, { name: 'Otávio Guimarães' });
      await notified(ctx, {
        name: 'Otávio Guimarães',
        kind: 'swap_request',
        about: 'Otávio Guimarães',
      });
      await ctx.open('/app');
      await ctx.page.getByRole('heading', { level: 1 }).first().waitFor();
    }),
    act('open the bell', ({ page }) => openBell(page)),
    act('open the alert', async ({ page }) => {
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /Otávio Guimarães pediu troca/ })
        .first()
        .click();
      await modal(page, 'Pedido de troca').waitFor({ timeout: 60_000 });
    }),
  ],
});
