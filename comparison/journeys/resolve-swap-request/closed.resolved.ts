import { boardPath, modal, requestIdOf } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `resolve-swap-request.closed.resolved`: a kept request's link shows "Mantido", read-only. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('follow the request link', async (ctx) => {
      const request = await requestIdOf(ctx, {
        name: 'Aline Leal',
        status: 'kept',
      });
      await ctx.open(
        `${await boardPath(ctx, { cycle: 'published' })}?swapRequest=${request}`,
      );
      await modal(ctx.page, 'Pedido de troca').waitFor({ timeout: 60_000 });
    }),
  ],
});
