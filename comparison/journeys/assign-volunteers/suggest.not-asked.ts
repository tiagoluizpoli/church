import { openBoard, sendJourneyCycle } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.suggest.not-asked`: before asking, "Sugerir escalas" says to ask first. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('send a new Cycle', (ctx) =>
      sendJourneyCycle(ctx, { month: 'next-free' }),
    ),
    act("open Kids' board for it", async (ctx) => {
      await openBoard(ctx, { cycle: 'journey' });
      await ctx.page
        .getByText('Peça a disponibilidade antes de sugerir escalas')
        .first()
        .waitFor();
    }),
  ],
});
