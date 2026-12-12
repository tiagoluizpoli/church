import { ahead, moveDialog } from '../_planning/helpers';
import { sentCycle } from '../_planning/sent';
import { openMove, setStart } from './_open';
import { act, defineJourney } from '@/journey';

const { steps } = sentCycle();

/** Leaf `move-sent-event.closed`: pick a new start, then Fechar. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...steps,
    openMove('Conferência'),
    setStart('pick the next day', { day: ahead(3) }),
    act('press Fechar', async ({ page }) => {
      const dialog = moveDialog(page);
      await dialog.getByRole('button', { name: 'Fechar', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
    }),
  ],
});
