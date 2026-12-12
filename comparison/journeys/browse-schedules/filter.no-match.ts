import { markEndedCycles } from '../_lib/schedules';
import { listLoaded, openList, search } from './_list';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.filter.no-match`: nothing matches; "Limpar filtros" brings every row back. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    markEndedCycles('church-owner'),
    openList(),
    act('search a name nothing has', ({ page }) => search(page, 'Zuleica')),
    act('press Limpar filtros', async ({ page }) => {
      await page.getByRole('button', { name: 'Limpar filtros' }).click();
      await page.waitForURL((url) => !url.search.includes('search='));
      await listLoaded(page);
    }),
  ],
});
