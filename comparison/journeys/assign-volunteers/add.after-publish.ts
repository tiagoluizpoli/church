import {
  notified,
  openBell,
  openBoard,
  signInAsPerson,
  toastCame,
  toastGone,
} from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `assign-volunteers.add.after-publish`: someone never told is placed on a published Schedule and told at once. */
export default defineJourney({
  persona: 'leader',
  // Alice's new Assignment has a fresh random id, and chips go by id: her
  // place among Vinícius's six colleagues changes from run to run.
  masks: [
    '[data-testid^="cycle-requirement-"]:has-text("Ricardo Fernandes"):has-text("Sabrina Machado")',
  ],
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
