import { markEndedCycles } from '../_lib/schedules';
import { openList } from './_list';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.leader.open-assign`: "Montar escala" on the leader's row opens the board. */
export default defineJourney({
  persona: 'leader',
  steps: [
    markEndedCycles('leader'),
    openList(),
    act('press Montar escala on Kids Fevereiro 2027', async ({ page }) => {
      await page
        .getByRole('row')
        .filter({ hasText: 'Fevereiro 2027' })
        .getByRole('link', { name: /^Montar escala/ })
        .click();
      await page.waitForURL((url) => url.pathname.endsWith('/assign'));
      await page
        .getByRole('heading', { level: 1, name: /Fevereiro 2027/ })
        .waitFor();
    }),
  ],
});
