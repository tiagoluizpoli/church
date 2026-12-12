import { openBoard } from '../_schedules';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `publish-schedule.past-cycle`: an ended Cycle's board has no "Publicar escala". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/cycles', 'open Ciclos'),
    act("open Kids' board on the ended Cycle", (ctx) =>
      openBoard(ctx, { cycle: 'past' }),
    ),
  ],
});
