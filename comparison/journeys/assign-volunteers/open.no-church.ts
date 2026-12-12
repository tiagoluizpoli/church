import { boardPath } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.open.no-church`: no Church, so the board's link ends on "Sem acesso à Igreja". */
export default defineJourney({
  persona: 'no-church',
  steps: [
    act('open the board link', async (ctx) => {
      await ctx.open(await boardPath(ctx, { cycle: 'asking' }));
      await ctx.page.getByText('Sem acesso à Igreja').first().waitFor();
    }),
  ],
});
