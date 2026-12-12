import { boardPath, toastCame, toastGone } from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

const MISSING = 'Não encontramos este pedido de troca.';

/** Leaf `resolve-swap-request.closed.not-found`: an unknown request's link leaves the board with a message. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('follow a link to an unknown request', async (ctx) => {
      await ctx.open(
        `${await boardPath(ctx, { cycle: 'published' })}?swapRequest=00000000-0000-4000-8000-000000000000`,
      );
      await toastCame(ctx.page, MISSING);
    }),
    wait('the message closes', ({ page }) => toastGone(page, MISSING)),
  ],
});
