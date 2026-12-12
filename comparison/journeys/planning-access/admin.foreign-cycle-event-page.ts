import {
  api,
  createCycle,
  DRAFT,
  perSide,
  setup,
  shown,
  toastsGone,
} from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

const cycle = perSide<string>();

/** Leaf `planning-access.admin.foreign-cycle-event-page`: New Event under a deleted Draft. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    setup('create and delete a Draft', cycle, async (context) => {
      const id = await createCycle(context, DRAFT);
      await api(context, 'DELETE', `/api/v1/admin/cycles/${id}`);
      return id;
    }),
    act('open its New Event page', async ({ open, page, side }) => {
      await open(`/app/cycles/${cycle.get(side)}/events/new`);
      await shown(page, 'Este ciclo não existe ou não está mais disponível.');
    }),
    toastsGone(),
  ],
});
