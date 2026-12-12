import {
  cancelEvent,
  firstEventOf,
  perSide,
  seededCycle,
  sentWithEvents,
  setup,
  shown,
} from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

const ids = perSide<{
  past: string;
  pastEvent: string;
  sent: string;
  cancelled: string;
}>();

/** Leaf `edit-draft-event.not-draft`: Event pages of a closed Cycle and of a cancelled Event. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    setup('find a closed Event and cancel one', ids, async (context) => {
      const past = await seededCycle(context, 'past');
      const { cycleId, casais } = await sentWithEvents(context);
      await cancelEvent(context, cycleId, casais.eventId);
      return {
        past,
        pastEvent: await firstEventOf(context, past),
        sent: cycleId,
        cancelled: casais.eventId,
      };
    }),
    act('open an Event of the closed Cycle', async ({ open, page, side }) => {
      const { past, pastEvent } = ids.get(side);
      await open(`/app/cycles/${past}/events/${pastEvent}`);
      await shown(page, 'Voltar ao ciclo');
    }),
    act('open the cancelled Event', async ({ open, page, side }) => {
      const { sent, cancelled } = ids.get(side);
      await open(`/app/cycles/${sent}/events/${cancelled}`);
      await shown(page, 'Voltar ao ciclo');
    }),
  ],
});
