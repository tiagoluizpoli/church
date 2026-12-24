import {
  closeDialogWith,
  draftWithEvents,
  openCycle,
  perSide,
  setup,
} from '../_planning/helpers';
import { OPEN_CYCLE } from '@/app-calls';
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
      await page.getByTestId(OPEN_CYCLE.buttonTestId).click();
      await page.getByTestId(OPEN_CYCLE.summaryTestId).waitFor();
    }),
    act('press Cancelar', ({ page }) => closeDialogWith(page, 'Cancelar')),
  ],
});
