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

/** Leaf `cancel-sent-event.event.hidden`: cancel and hide at once. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    act('choose Cancelar evento on Conferência', async ({ page }) => {
      await chooseMenuItem(page, 'Conferência', 'Cancelar evento');
      await cancelDialogReady(page);
    }),
    act('tick hide, type cancelar and confirm', ({ page }) =>
      confirmCancel(page, { confirm: 'Cancelar evento', hide: true }),
    ),
    toastsGone(),
    act('press Fechar', ({ page }) => closeCancelDone(page)),
  ],
});
