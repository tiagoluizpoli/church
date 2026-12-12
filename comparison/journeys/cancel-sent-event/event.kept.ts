import { cancelDialogReady, chooseMenuItem } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `cancel-sent-event.event.kept`: "Manter evento" cancels nothing. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    act('choose Cancelar evento on Conferência', async ({ page }) => {
      await chooseMenuItem(page, 'Conferência', 'Cancelar evento');
      await cancelDialogReady(page);
    }),
    act('press Manter evento', async ({ page }) => {
      const dialog = page.getByTestId('event-cancel-dialog');
      await dialog.getByRole('button', { name: 'Manter evento' }).click();
      await dialog.waitFor({ state: 'detached' });
    }),
  ],
});
