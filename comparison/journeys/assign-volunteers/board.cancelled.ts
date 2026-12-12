import { cancelFirstEvent, openBoard } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.board.cancelled`: a cancelled Event shows struck through, "Cancelado". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act("cancel the published Cycle's first Event", (ctx) =>
      cancelFirstEvent(ctx, 'published'),
    ),
    act("open Kids' board", async (ctx) => {
      await openBoard(ctx, { cycle: 'published' });
      await ctx.page.getByText('Cancelado').first().waitFor();
    }),
  ],
});
