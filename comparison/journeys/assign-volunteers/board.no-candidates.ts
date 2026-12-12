import { needRole, openBoard, sendJourneyCycle } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.board.no-candidates`: a Ministry where nobody holds the Role its Shifts need. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('make Recepção serve the Wednesday service', async (ctx) => {
      await needRole(ctx, {
        ministry: 'Recepção',
        role: 'Recepcionista',
      });
      await sendJourneyCycle(ctx, { month: 'next-free' });
    }),
    act("open Recepção's board", async (ctx) => {
      await openBoard(ctx, { ministry: 'Recepção', cycle: 'journey' });
      await ctx.page
        .getByText('Ainda não há voluntários elegíveis para este ciclo.')
        .first()
        .waitFor();
    }),
  ],
});
