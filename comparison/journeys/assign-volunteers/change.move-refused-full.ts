import { openBoard, place } from '../_schedules';
import { act, defineJourney } from '@/journey';

const FULL = ['Ana Ferreira', 'Arthur Guimarães', 'Bianca Cardoso'];

/** Leaf `assign-volunteers.change.move-refused-full`: "Mover" to a full sibling Sector is refused. */
export default defineJourney({
  persona: 'leader',
  // The three placed have fresh random ids, and chips go by id: their order in
  // the full Maternal Auxiliar changes from run to run.
  masks: [
    '[data-testid^="cycle-requirement-"]:has-text("Bianca Cardoso"):has-text("Arthur Guimarães")',
  ],
  steps: [
    act('fill Maternal Auxiliar, place Alice Viana in Kids', async (ctx) => {
      for (const name of FULL) {
        await place(ctx, {
          cycle: 'asking',
          role: 'Auxiliar',
          sector: 'Maternal',
          name,
        });
      }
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
    act('press Mover', async ({ page }) => {
      await page.getByRole('button', { name: 'Mover', exact: true }).click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'Maternal', exact: true })
        .waitFor();
    }),
    act('choose the full Maternal', async ({ page }) => {
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'Maternal', exact: true })
        .click();
      await page.getByText('Não salvo').first().waitFor();
    }),
  ],
});
