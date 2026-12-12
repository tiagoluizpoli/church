import { openBoard, sendJourneyCycle } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.board.started`: on this month's Cycle, the Shifts already begun are read-only. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('send a Cycle for this month', (ctx) =>
      sendJourneyCycle(ctx, { month: 'current' }),
    ),
    act("open Kids' board", async (ctx) => {
      await openBoard(ctx, { cycle: 'journey' });
      await ctx.page
        .getByText(/começou às .* somente para leitura/)
        .first()
        .waitFor();
    }),
  ],
});
