import { markEndedCycles } from '../_lib/schedules';
import { openList } from './_list';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.admin.every-ministry`: every Ministry's rows, counts and filter. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    markEndedCycles('church-admin'),
    openList(),
    act('open the Ministério filter', async ({ page }) => {
      await page.getByRole('combobox', { name: 'Ministério' }).click();
      await page.getByRole('option', { name: 'Recepção' }).waitFor();
    }),
  ],
});
