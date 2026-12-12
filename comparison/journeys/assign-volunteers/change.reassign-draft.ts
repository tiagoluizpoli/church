import { openBoard, place, toastCame, toastGone } from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `assign-volunteers.change.reassign-draft`: on an unpublished Schedule, someone else takes a placed spot. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('place Alice Viana and open the board', async (ctx) => {
      await place(ctx, {
        cycle: 'asking',
        role: 'Auxiliar',
        sector: 'Kids',
        name: 'Alice Viana',
      });
      await openBoard(ctx, { cycle: 'asking' });
    }),
    act("open Alice Viana's chip", async ({ page }) => {
      await page
        .getByRole('button', { name: 'Alice Viana', exact: true })
        .first()
        .click();
      await page
        .getByRole('textbox', { name: 'Buscar voluntários', exact: true })
        .waitFor();
    }),
    act('pick Ana Ferreira instead', async ({ page }) => {
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^Ana Ferreira/ })
        .first()
        .click();
      await toastCame(page, 'Ana Ferreira');
    }),
    wait('the toast closes', ({ page }) => toastGone(page, 'Ana Ferreira')),
  ],
});
