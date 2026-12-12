import {
  cancelDialogReady,
  closeCancelDone,
  confirmCancel,
  toastsGone,
} from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { act, defineJourney } from '@/journey';

const { fixture, steps } = sentCycle();

/** Leaf `cancel-sent-event.event.from-page-done`: cancel from the Event page, then Fechar. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    act('open the Conferência page', async ({ open, page, side }) => {
      const { cycleId, conferencia } = fixture.get(side);
      await open(`/app/cycles/${cycleId}/events/${conferencia.eventId}`);
      await page
        .getByRole('button', { name: 'Cancelar Conferência' })
        .waitFor();
    }),
    act('press Cancelar evento', async ({ page }) => {
      await page.getByRole('button', { name: 'Cancelar Conferência' }).click();
      await cancelDialogReady(page);
    }),
    act('type cancelar and confirm', ({ page }) =>
      confirmCancel(page, { confirm: 'Cancelar evento' }),
    ),
    toastsGone(),
    act('press Fechar', ({ page }) => closeCancelDone(page)),
  ],
});
