import { openBoard, place, toastCame, toastGone } from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `assign-volunteers.change.move`: "Mover" takes a placed person to Maternal, same Role and Shift. */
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
      await page.getByRole('button', { name: 'Mover', exact: true }).waitFor();
    }),
    act('press Mover', ({ page }) =>
      page.getByRole('button', { name: 'Mover', exact: true }).click(),
    ),
    act('choose Maternal', async ({ page }) => {
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'Maternal', exact: true })
        .click();
      await toastCame(page, 'Alice Viana foi movido');
    }),
    wait('the toast closes', ({ page }) =>
      toastGone(page, 'Alice Viana foi movido'),
    ),
  ],
});
