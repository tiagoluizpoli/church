import {
  assignmentByName,
  boardPath,
  callApi,
  modal,
  raiseSwap,
  requestIdOf,
} from '../_schedules';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `resolve-swap-request.closed.withdrawn`: a withdrawn request's link shows "O voluntário desistiu do pedido". */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('ask for a swap, then withdraw it', async (ctx) => {
      await raiseSwap(ctx, { name: 'Rafael Moura' });
      const { id } = await assignmentByName(ctx, { name: 'Rafael Moura' });
      await callApi(ctx, {
        method: 'DELETE',
        path: `/api/v1/volunteer/assignments/${id}/swap-requests/current`,
      });
    }),
    signInAs('leader'),
    act('follow the request link', async (ctx) => {
      const request = await requestIdOf(ctx, { name: 'Rafael Moura' });
      await ctx.open(
        `${await boardPath(ctx, { cycle: 'published' })}?swapRequest=${request}`,
      );
      await modal(ctx.page, 'Pedido de troca').waitFor({ timeout: 60_000 });
    }),
  ],
});
