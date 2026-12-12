import { openBoard } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.board.not-serving`: Intercessão's board on the Cycle only Kids serves. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act("open Intercessão's board on the published Cycle", async (ctx) => {
      await openBoard(ctx, { ministry: 'Intercessão', cycle: 'published' });
      await ctx.page.getByText('Não serve neste Ciclo').first().waitFor();
    }),
  ],
});
