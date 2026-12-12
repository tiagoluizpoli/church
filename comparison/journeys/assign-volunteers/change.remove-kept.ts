import { modal, openBoard } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.change.remove-kept`: "Remover escala" on a placed chip, then "Manter escala". */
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
    act('press Manter escala', async ({ page }) => {
      await modal(page, 'Remover esta escala?')
        .getByRole('button', { name: 'Manter escala' })
        .click();
      await modal(page, 'Remover esta escala?').waitFor({ state: 'detached' });
    }),
  ],
});
