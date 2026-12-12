import { openBell, place, publish } from '../_schedules';
import { act, defineJourney, navigate, signInAs } from '@/journey';

/** Leaf `publish-schedule.notice-unassigned`: a Kids member left out is not told, but sees the published Schedule. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act("publish Kids' asking Schedule with only Alice Viana", async (ctx) => {
      await place(ctx, {
        cycle: 'asking',
        role: 'Auxiliar',
        sector: 'Kids',
        name: 'Alice Viana',
      });
      await publish(ctx, { cycle: 'asking' });
    }),
    signInAs('volunteer'),
    navigate('/app/my-schedule', 'open Minha escala as Rafael Moura'),
    act('open the bell', ({ page }) => openBell(page)),
  ],
});
