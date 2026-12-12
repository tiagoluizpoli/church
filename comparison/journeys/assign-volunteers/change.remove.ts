import { modal, openBoard, toastCame, toastGone } from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `assign-volunteers.change.remove`: "Remover escala" on a placed chip, then confirming. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the published board', (ctx) =>
      openBoard(ctx, { cycle: 'published' }),
    ),
    act("open Vinícius Xavier's chip", async ({ page }) => {
      await page
        .getByRole('button', { name: 'Vinícius Xavier', exact: true })
        .first()
        .click();
      await page.getByRole('button', { name: 'Remover escala' }).waitFor();
    }),
    act('press Remover escala', async ({ page }) => {
      await page.getByRole('button', { name: 'Remover escala' }).click();
      await modal(page, 'Remover esta escala?').waitFor();
    }),
    act('confirm Remover escala', async ({ page }) => {
      await modal(page, 'Remover esta escala?')
        .getByRole('button', { name: 'Remover escala' })
        .click();
      await toastCame(page, 'Vinícius Xavier foi removido(a)');
    }),
    wait('the toast closes', ({ page }) =>
      toastGone(page, 'Vinícius Xavier foi removido(a)'),
    ),
  ],
});
