import { toastsGone } from '../_planning/helpers';
import { openNewCycle } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `create-cycle.suggested`: keep the suggested days and name, create. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openNewCycle,
    act('press Criar ciclo', async ({ page }) => {
      await page.getByTestId('create-cycle-button').click();
      await page.waitForURL((url) =>
        /\/app\/cycles\/[^/]+$/.test(url.pathname),
      );
      await page.getByTestId('selected-cycle-name').waitFor();
    }),
    toastsGone(),
  ],
});
