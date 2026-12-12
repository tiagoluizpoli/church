import {
  closeDialogWith,
  draftWithEvents,
  openCycle,
  perSide,
  setup,
} from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

const cycle = perSide<string>();

/** Leaf `send-cycle.cancelled`: the Send dialog's counts, then Cancelar. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    setup(
      'create a Draft with Events',
      cycle,
      async (context) => (await draftWithEvents(context)).cycleId,
    ),
    openCycle('open the Draft', cycle.get),
    act('press Enviar aos ministérios', async ({ page }) => {
      await page.getByTestId('send-cycle-button').click();
      await page.getByTestId('cycle-send-summary').waitFor();
    }),
    act('press Cancelar', ({ page }) => closeDialogWith(page, 'Cancelar')),
  ],
});
