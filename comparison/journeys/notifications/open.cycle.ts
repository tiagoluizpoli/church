import { clickUnread, openBell } from '../_lib/notifications';
import { waitForOutbox } from '../_lib/scheduling';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `notifications.open.cycle`: the owner moves Fevereiro's first "Culto
 * de Quarta" an hour later; Otávio, who leads only Kids, opens the notice and
 * Kids's Schedule opens.
 */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('the owner moves an Event of Fevereiro 2027', async (context) => {
      await context.signIn('church-owner');
      const [event] = await context.query(
        `select e.id, e.cycle_id,
           to_char((e.start + interval '1 hour') at time zone 'UTC',
                   'YYYY-MM-DD"T"HH24:MI:SS"Z"') as moved
         from event e join cycle c on c.id = e.cycle_id
         where c.name = 'Fevereiro 2027' and e.title = 'Culto de Quarta'
         order by e.start limit 1`,
      );
      if (!event) throw new Error('no Culto de Quarta in Fevereiro 2027');
      await context.api({
        method: 'POST',
        path: `/api/v1/admin/cycles/${event.cycle_id}/events/${event.id}/move`,
        body: { start: event.moved },
      });
      await waitForOutbox(context);
      await context.signIn('leader');
      await context.open('/app');
    }),
    act('open the bell', ({ page }) => openBell(page)),
    act('click the change', async ({ page }) => {
      await clickUnread(page, 'Alterado: Culto de Quarta');
      await page.waitForURL((url) =>
        url.pathname.startsWith('/app/schedules/'),
      );
    }),
  ],
});
