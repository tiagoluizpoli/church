import { shiftPath } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `request-swap.not-serving`: a Church Member who serves nowhere opens a Shift link. */
export default defineJourney({
  persona: 'member',
  steps: [
    act('open a Shift link', async (ctx) => {
      await ctx.open(await shiftPath(ctx, { name: 'Rafael Moura' }));
      await ctx.page
        .getByText('Você ainda não serve em nenhum ministério.')
        .waitFor();
    }),
  ],
});
