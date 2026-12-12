import { boardPath, modal, requestIdOf } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `resolve-swap-request.open.off-board`: the request's day is filtered out; it opens offering only "Manter". */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('follow the request link with another day shown', async (ctx) => {
      const request = await requestIdOf(ctx, {
        name: 'Fábio Pacheco',
        status: 'open',
      });
      // A day of the Cycle other than the request's own.
      const [day] = await ctx.query(
        `select to_char(min(e.start at time zone 'America/Sao_Paulo'), 'YYYY-MM-DD') as day
         from event e where e.cycle_id = (select s.cycle_id from (
           select e2.cycle_id from swap_request sr join shift sh on sh.id = sr.shift_id
           join ministry_participation p on p.id = sh.participation_id
           join event e2 on e2.id = p.event_id where sr.id = $1) s)`,
        [request],
      );
      await ctx.open(
        `${await boardPath(ctx, { cycle: 'published' })}?days=${day?.day}&swapRequest=${request}`,
      );
      await modal(ctx.page, 'Pedido de troca').waitFor({ timeout: 60_000 });
    }),
  ],
});
