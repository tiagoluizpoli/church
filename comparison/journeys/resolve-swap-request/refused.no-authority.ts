import { boardPath, requestIdOf } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `resolve-swap-request.refused.no-authority`: a Volunteer follows a Swap request alert's link. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act("follow the alert's link", async (ctx) => {
      const request = await requestIdOf(ctx, {
        name: 'Aline Leal',
        status: 'open',
      });
      await ctx.open(
        `${await boardPath(ctx, { cycle: 'published' })}?swapRequest=${request}`,
      );
      await ctx.page
        .getByText(
          /Sem acesso à Igreja|Algo deu errado|Esta página|Só líderes podem abrir/,
        )
        .first()
        .waitFor();
      await ctx.page.waitForLoadState('networkidle');
    }),
  ],
});
