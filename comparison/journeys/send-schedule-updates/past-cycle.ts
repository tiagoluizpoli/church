import { openBoard } from '../_schedules';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `send-schedule-updates.past-cycle`: an ended Cycle's board has no "Enviar atualizações" nor unsent count. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/cycles', 'open Ciclos'),
    act("open Kids' board on the ended Cycle", (ctx) =>
      openBoard(ctx, { cycle: 'past' }),
    ),
  ],
});
