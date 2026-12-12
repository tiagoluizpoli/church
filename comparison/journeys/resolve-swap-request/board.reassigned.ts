import { openBoard, toastCame, toastGone } from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `resolve-swap-request.board.reassigned`: putting someone else in Fábio's place covers his request at once. */
export default defineJourney({
  persona: 'leader',
  // Alice's new Assignment has a fresh random id, and chips go by id: her
  // place among Fábio's six colleagues changes from run to run.
  masks: [
    '[data-testid^="cycle-requirement-"]:has-text("Leonardo Batista"):has-text("Juliana Soares")',
  ],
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
      await page
        .getByRole('textbox', { name: 'Buscar voluntários', exact: true })
        .waitFor();
    }),
    act('pick Alice Viana instead', async ({ page }) => {
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^Alice Viana/ })
        .first()
        .click();
      await toastCame(page, 'Alice Viana');
    }),
    wait('the toast closes', ({ page }) => toastGone(page, 'Alice Viana')),
  ],
});
