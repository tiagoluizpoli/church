import {
  cancelDialogReady,
  chooseMenuItem,
  expandEvent,
} from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `cancel-sent-event.block.not-cancelled`: "Manter bloco" closes without cancelling. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    act('expand Conferência', ({ page }) => expandEvent(page, 'Conferência')),
    act('choose Cancelar bloco on Abertura', async ({ page }) => {
      await chooseMenuItem(page, 'Abertura', 'Cancelar bloco');
      await cancelDialogReady(page);
    }),
    act('press Manter bloco', async ({ page }) => {
      const dialog = page.getByTestId('event-cancel-dialog');
      await dialog.getByRole('button', { name: 'Manter bloco' }).click();
      await dialog.waitFor({ state: 'detached' });
    }),
  ],
});
