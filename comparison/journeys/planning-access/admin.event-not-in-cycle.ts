import {
  CURRENT,
  createCycle,
  draftWithEvents,
  perSide,
  setup,
  shown,
  toastsGone,
} from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

const ids = perSide<{ other: string; eventId: string }>();

/** Leaf `planning-access.admin.event-not-in-cycle`: an Event address under another Cycle. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    setup('create two Cycles', ids, async (context) => {
      const { retiro } = await draftWithEvents(context);
      const other = await createCycle(context, CURRENT);
      return { other, eventId: retiro.eventId };
    }),
    act(
      'open the Event under the other Cycle',
      async ({ open, page, side }) => {
        const { other, eventId } = ids.get(side);
        await open(`/app/cycles/${other}/events/${eventId}`);
        await shown(page, 'Este evento não foi encontrado neste ciclo.');
      },
    ),
    toastsGone(),
  ],
});
