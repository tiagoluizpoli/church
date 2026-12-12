import { openBoard, place, sendJourneyCycle } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `publish-schedule.not-asked`: before asking for availability there is no "Publicar escala". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('send a new Cycle and place Alice Viana', async (ctx) => {
      await sendJourneyCycle(ctx, { month: 'next-free' });
      await place(ctx, {
        cycle: 'journey',
        role: 'Auxiliar',
        sector: 'Kids',
        name: 'Alice Viana',
      });
    }),
    act("open Kids' board", (ctx) => openBoard(ctx, { cycle: 'journey' })),
  ],
});
