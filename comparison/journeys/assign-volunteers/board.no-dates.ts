import { openBoard, sentCycle } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.board.no-dates`: the board of a Cycle with no Events. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('create a Cycle with no Events', (ctx) =>
      sentCycle(ctx, { month: 'next-free', templates: false, send: false }),
    ),
    act("open Kids' board for it", async (ctx) => {
      await openBoard(ctx, { cycle: 'journey' });
      await ctx.page.getByText('Ainda não há datas neste ciclo').waitFor();
    }),
  ],
});
