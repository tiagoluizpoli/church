import { modal, openBoard, toastCame, toastGone } from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `resolve-swap-request.board.removed-or-moved`: removing Fábio on the board covers his request at once. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the published board', (ctx) =>
      openBoard(ctx, { cycle: 'published' }),
    ),
    act("open Fábio Pacheco's chip", async ({ page }) => {
      await page
        .getByRole('group', { name: 'Fábio Pacheco' })
        .getByRole('button', { name: 'Fábio Pacheco', exact: true })
        .first()
        .click();
      await page.getByRole('button', { name: 'Remover escala' }).waitFor();
    }),
    act('remove him', async ({ page }) => {
      await page.getByRole('button', { name: 'Remover escala' }).click();
      await modal(page, 'Remover esta escala?')
        .getByRole('button', { name: 'Remover escala' })
        .click();
      await toastCame(page, 'Fábio Pacheco foi removido(a)');
    }),
    wait('the toast closes', ({ page }) =>
      toastGone(page, 'Fábio Pacheco foi removido(a)'),
    ),
  ],
});
