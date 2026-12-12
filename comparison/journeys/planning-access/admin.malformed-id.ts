import { shown, toastsGone } from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

// The inventory saw the load error; a version may answer not-found instead.
const LOAD_FAILED_OR_MISSING =
  /Não foi possível carregar este ciclo\.|Este ciclo não existe ou não está mais disponível\./;

/** Leaf `planning-access.admin.malformed-id`: a Cycle address with a bad id. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('open a malformed Cycle address', async ({ open, page }) => {
      await open('/app/cycles/nao-e-um-ciclo');
      await shown(page, LOAD_FAILED_OR_MISSING);
    }),
    toastsGone(),
    act('open New Event under it', async ({ open, page }) => {
      await open('/app/cycles/nao-e-um-ciclo/events/new');
      await shown(page, LOAD_FAILED_OR_MISSING);
    }),
    toastsGone('the second toasts close'),
  ],
});
