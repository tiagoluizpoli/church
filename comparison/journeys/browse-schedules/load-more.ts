import { markEndedCycles } from '../_lib/schedules';
import { openList, pickListFilter } from './_list';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.load-more`: with three more Ministries, Todos holds more than a page. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    markEndedCycles('church-owner'),
    act('create three Ministries', async ({ api }) => {
      for (const name of ['Louvor', 'Som', 'Zeladoria']) {
        await api({
          method: 'POST',
          path: '/api/v1/ministries/',
          body: { name },
        });
      }
    }),
    openList(),
    act('switch Período to Todos', ({ page }) =>
      pickListFilter(page, 'Período', 'Todos'),
    ),
    act('press Carregar mais', async ({ page }) => {
      const rows = await page.getByRole('row').count();
      await page.getByRole('button', { name: 'Carregar mais' }).click();
      await page.waitForFunction(
        (before) => document.querySelectorAll('[role=row], tr').length > before,
        rows,
      );
    }),
  ],
});
