import { boardPath, requestIdOf, signInAsPerson } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `resolve-swap-request.refused.other-ministry`: Intercessão's leader follows a Kids request's link. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    act("sign in as Sérgio Lacerda, Intercessão's leader", (ctx) =>
      signInAsPerson(ctx, 'Sérgio Lacerda'),
    ),
    act("follow a Kids request's link", async (ctx) => {
      const request = await requestIdOf(ctx, {
        name: 'Aline Leal',
        status: 'open',
      });
      await ctx.open(
        `${await boardPath(ctx, { cycle: 'published' })}?swapRequest=${request}`,
      );
      await ctx.page.getByText('Esta página não existe').waitFor();
    }),
  ],
});
