import { waitForOutbox } from '../_lib/scheduling';
import { assignmentByName, callApi, raiseSwap, shiftPath } from '../_schedules';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `request-swap.moved`: the leader moved you to another spot; the request reads as handled. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('ask for a swap', (ctx) => raiseSwap(ctx, { name: 'Rafael Moura' })),
    signInAs('leader'),
    act('the leader moves Rafael Moura to Maternal', async (ctx) => {
      const { id } = await assignmentByName(ctx, { name: 'Rafael Moura' });
      // Make room in the same Shift's Maternal Auxiliar, then move him there.
      const [target] = await ctx.query(
        `select r.id as requirement, (select a2.id from assignment a2
           where a2.shift_requirement_id = r.id and a2.status <> 'cancelled' limit 1) as occupant
         from assignment a join shift_requirement r on r.shift_id = a.shift_id
         join sector se on se.id = r.sector_id join role ro on ro.id = r.role_id
         where a.id = $1 and se.name = 'Maternal' and ro.name = 'Auxiliar'`,
        [id],
      );
      if (!target) throw new Error('no Maternal Auxiliar on that Shift');
      await callApi(ctx, {
        method: 'DELETE',
        path: `/api/v1/assign/assignments/${target.occupant}`,
      });
      await callApi(ctx, {
        method: 'PATCH',
        path: `/api/v1/assign/assignments/${id}/move`,
        body: { shiftRequirementId: target.requirement },
      });
      // The move's notices reach Rafael's bell through the outbox: let them all
      // land before his Shift page is captured, or its badge count flickers.
      await waitForOutbox(ctx);
    }),
    signInAs('volunteer'),
    act('open the Shift page', async (ctx) => {
      await ctx.open(await shiftPath(ctx, { name: 'Rafael Moura' }));
      await ctx.page.getByText(/Pedido de troca atendido/).waitFor();
    }),
  ],
});
