import { shown, toastsGone } from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

/** Leaf `planning-access.admin.malformed-id`: a Cycle address with a bad id. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('open a malformed Cycle address', async ({ open, page }) => {
      await open('/app/cycles/nao-e-um-ciclo');
      await shown(page, 'Não foi possível carregar este ciclo.');
    }),
    toastsGone(),
    act('open New Event under it', async ({ open, page }) => {
      await open('/app/cycles/nao-e-um-ciclo/events/new');
      await shown(page, 'Não foi possível carregar este ciclo.');
    }),
    toastsGone('the second toasts close'),
  ],
});
