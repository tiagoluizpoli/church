import { ministryId } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.open.unknown`: a board link naming a Cycle that does not exist. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open a board link to an unknown Cycle', async (ctx) => {
      const kids = await ministryId(ctx, 'Kids');
      await ctx.open(
        `/app/schedules/${kids}/00000000-0000-4000-8000-000000000000/assign`,
      );
      await ctx.page.getByText('Esta página não existe').waitFor();
    }),
  ],
});
