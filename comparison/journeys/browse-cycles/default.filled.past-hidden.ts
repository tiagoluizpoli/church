import { shown } from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-cycles.default.filled.past-hidden`: the closed Cycle is counted below the list. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    act('open Cycles', async ({ open, page }) => {
      await open('/app/cycles');
      await shown(page, 'ciclo encerrado não aparece aqui.');
    }),
    act('press Ver encerrados', async ({ page }) => {
      await page.getByRole('button', { name: 'Ver encerrados' }).click();
      await page.waitForURL(
        (url) => url.searchParams.get('status')?.includes('past') === true,
      );
    }),
  ],
});
