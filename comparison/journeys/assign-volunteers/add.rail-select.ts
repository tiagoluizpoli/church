import { openBoard, toastCame, toastGone } from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `assign-volunteers.add.rail-select`: select a person in the list, then "Escalar <Nome>" on a cell. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the asking board', (ctx) => openBoard(ctx, { cycle: 'asking' })),
    act('select Alice Viana in the list', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Selecionar turno para Alice Viana' })
        .click();
      await page
        .getByRole('button', { name: 'Escalar Alice Viana' })
        .first()
        .waitFor();
    }),
    act('press Escalar Alice Viana on the first cell', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Escalar Alice Viana' })
        .first()
        .click();
      await toastCame(page, 'Alice Viana foi escalado(a)');
    }),
    wait('the toast closes', ({ page }) =>
      toastGone(page, 'Alice Viana foi escalado(a)'),
    ),
  ],
});
