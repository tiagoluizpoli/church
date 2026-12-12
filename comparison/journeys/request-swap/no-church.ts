import { shiftPath } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `request-swap.no-church`: no Church, so a Shift link ends on the no-access page. */
export default defineJourney({
  persona: 'no-church',
  steps: [
    act('open a Shift link', async (ctx) => {
      await ctx.open(await shiftPath(ctx, { name: 'Rafael Moura' }));
      await ctx.page.getByText('Sem acesso à Igreja').first().waitFor();
    }),
  ],
});
