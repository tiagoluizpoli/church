import {
  cancelDialogReady,
  chooseMenuItem,
  closeCancelDone,
  confirmCancel,
  toastsGone,
} from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `cancel-sent-event.event.no-volunteers`: cancel an Event nobody serves at. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    act('choose Cancelar evento on Conferência', async ({ page }) => {
      await chooseMenuItem(page, 'Conferência', 'Cancelar evento');
      await cancelDialogReady(page);
    }),
    act('type cancelar and confirm', ({ page }) =>
      confirmCancel(page, { confirm: 'Cancelar evento' }),
    ),
    toastsGone(),
    act('press Fechar', ({ page }) => closeCancelDone(page)),
  ],
});
