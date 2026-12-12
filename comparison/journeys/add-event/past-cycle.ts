import { perSide, seededCycle, setup, shown } from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

const cycle = perSide<string>();

/** Leaf `add-event.past-cycle`: New Event under a closed Cycle, by address. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    setup('find the closed Cycle', cycle, (context) =>
      seededCycle(context, 'past'),
    ),
    act('open its New Event page', async ({ open, page, side }) => {
      await open(`/app/cycles/${cycle.get(side)}/events/new`);
      await shown(page, 'Não é possível adicionar eventos a um ciclo passado.');
    }),
  ],
});
