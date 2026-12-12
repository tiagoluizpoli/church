import { openBoard } from '../_schedules';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `assign-volunteers.board.past-cycle`: Ciclos marks last month's Cycle ended; its board is read-only. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/cycles', 'open Ciclos'),
    act("open Kids' board on the ended Cycle", async (ctx) => {
      await openBoard(ctx, { cycle: 'past' });
      await ctx.page
        .getByText('Este ciclo já terminou. A escala fica só para consulta.')
        .waitFor();
    }),
  ],
});
