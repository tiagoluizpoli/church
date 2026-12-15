import { openBoard, steadyChipRows, toastCame, toastGone } from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

/** The requirement card where Alice lands, found by two of its other chips. */
const CARD =
  '[data-testid^="cycle-requirement-"]' +
  ':has-text("Leonardo Batista"):has-text("Juliana Soares")';

/** Leaf `resolve-swap-request.board.reassigned`: putting someone else in Fábio's place covers his request at once. */
export default defineJourney({
  persona: 'leader',
  // App bug #1636: the board orders chips by random id, not by placement time,
  // so Alice's place among Fábio's six colleagues changes from run to run. Only
  // the card's chip row is masked; remove the mask once #1636 is fixed.
  masks: [`${CARD} > div.flex-wrap`],
  steps: [
    act('open the published board', async (ctx) => {
      await openBoard(ctx, { cycle: 'published' });
      await steadyChipRows(ctx.page);
    }),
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
