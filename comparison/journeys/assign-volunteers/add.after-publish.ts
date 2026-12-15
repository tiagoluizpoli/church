import {
  notified,
  openBell,
  openBoard,
  signInAsPerson,
  steadyChipRows,
  toastCame,
  toastGone,
} from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

/** The requirement card where Alice lands, found by two of its other chips. */
const CARD =
  '[data-testid^="cycle-requirement-"]' +
  ':has-text("Ricardo Fernandes"):has-text("Sabrina Machado")';

/** Leaf `assign-volunteers.add.after-publish`: someone never told is placed on a published Schedule and told at once. */
export default defineJourney({
  persona: 'leader',
  // App bug #1636: the board orders chips by random id, not by placement time,
  // so Alice's place among Vinícius's six colleagues changes from run to run. Only
  // the card's chip row is masked; remove the mask once #1636 is fixed.
  masks: [`${CARD} > div.flex-wrap`],
  steps: [
    act('open the published board', async (ctx) => {
      await openBoard(ctx, { cycle: 'published' });
      await steadyChipRows(ctx.page);
    }),
    act("open Vinícius Xavier's chip", async ({ page }) => {
      await page
        .getByRole('button', { name: 'Vinícius Xavier', exact: true })
        .first()
        .click();
      await page.getByRole('button', { name: 'Remover escala' }).waitFor();
    }),
    act('remove him', async ({ page }) => {
      await page.getByRole('button', { name: 'Remover escala' }).click();
      await page
        .getByRole('dialog', { name: 'Remover esta escala?' })
        .getByRole('button', { name: 'Remover escala' })
        .click();
      await toastCame(page, 'Vinícius Xavier foi removido(a)');
    }),
    wait('the removal toast closes', ({ page }) =>
      toastGone(page, 'Vinícius Xavier foi removido(a)'),
    ),
    act('press Adicionar on the open place', async ({ page }) => {
      await page.getByRole('button', { name: 'Adicionar' }).first().click();
      await page
        .getByRole('textbox', { name: 'Buscar voluntários', exact: true })
        .waitFor();
    }),
    act('pick Alice Viana, never told', async ({ page }) => {
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^Alice Viana/ })
        .first()
        .click();
      await toastCame(page, 'Alice Viana foi escalado(a)');
    }),
    wait('the placement toast closes', ({ page }) =>
      toastGone(page, 'Alice Viana foi escalado(a)'),
    ),
    act('sign in as Alice Viana', async (ctx) => {
      await notified(ctx, { name: 'Alice Viana', kind: 'schedule_published' });
      await signInAsPerson(ctx, 'Alice Viana');
    }),
    act('open the bell', ({ page }) => openBell(page)),
  ],
});
