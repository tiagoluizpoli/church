import { boardPath } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.open.other-ministry`: the Kids leader opens Intercessão's board link. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act("open Intercessão's board link", async (ctx) => {
      await ctx.open(
        await boardPath(ctx, { ministry: 'Intercessão', cycle: 'asking' }),
      );
      await ctx.page.getByText('Esta página não existe').waitFor();
    }),
  ],
});
