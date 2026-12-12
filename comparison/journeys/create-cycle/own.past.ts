import { day, fillCycleForm, toastsGone } from '../_planning/helpers';
import { openNewCycle } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `create-cycle.own.past`: own name and days that are all over. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openNewCycle,
    act('type a name and pick past days', ({ page }) =>
      fillCycleForm(page, {
        name: 'Ciclo passado',
        startDate: day(-90),
        endDate: day(-80),
      }),
    ),
    act('press Criar ciclo when it is enabled', async ({ page }) => {
      const submit = page.getByTestId('create-cycle-button');
      if (await submit.isDisabled()) return;
      await submit.click();
      await page.waitForURL((url) =>
        /\/app\/cycles\/[^/]+$/.test(url.pathname),
      );
      await page.getByTestId('selected-cycle-name').waitFor();
    }),
    toastsGone(),
  ],
});
