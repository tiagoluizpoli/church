import { ministryId } from '../_lib/invitations';
import { cancelAndHideEvent, waitForOutbox } from '../_lib/scheduling';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `my-schedule.full.no-events`: every Event of Janeiro 2027, which only
 * Kids serves and has published, is cancelled and hidden; Rafael opens Kids's
 * Janeiro Schedule.
 */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act(
      'the owner cancels and hides every Event of Janeiro 2027',
      async (context) => {
        await context.signIn('church-owner');
        const events = await context.query(
          `select e.id, e.cycle_id from event e join cycle c on c.id = e.cycle_id
         where c.name = 'Janeiro 2027' and e.status <> 'cancelled' order by e.start`,
        );
        for (const event of events) {
          await cancelAndHideEvent(context, {
            id: event.id as string,
            cycleId: event.cycle_id as string,
          });
        }
        await waitForOutbox(context);
        await context.signIn('volunteer');
        await context.open(
          `/app/my-schedule/${await ministryId(context, 'Kids')}/${events[0]?.cycle_id}`,
        );
      },
    ),
  ],
});
