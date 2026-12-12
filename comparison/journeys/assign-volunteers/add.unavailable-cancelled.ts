import { modal, openBoard, unavailableForFirstShift } from '../_schedules';
import { act, defineJourney } from '@/journey';

const who: Record<string, string> = {};

/** Leaf `assign-volunteers.add.unavailable-cancelled`: placing someone who is unavailable; "Cancelar" places nobody. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the asking board', async (ctx) => {
      who[ctx.side] = await unavailableForFirstShift(ctx);
      await openBoard(ctx, { cycle: 'asking' });
    }),
    act('press Adicionar on the first Auxiliar place', async ({ page }) => {
      await page.getByRole('button', { name: 'Adicionar' }).first().click();
      await page
        .getByRole('textbox', { name: 'Buscar voluntários', exact: true })
        .waitFor();
    }),
    act('search for the unavailable person', async ({ page, side }) => {
      await page
        .getByRole('textbox', { name: 'Buscar voluntários', exact: true })
        .fill(who[side] as string);
    }),
    act('pick them', async ({ page, side }) => {
      await page
        .getByRole('dialog')
        .getByRole('button', { name: new RegExp(`^${who[side]}`) })
        .first()
        .click();
      await modal(page, 'Designar mesmo assim?').waitFor();
    }),
    act('press Cancelar', async ({ page }) => {
      await modal(page, 'Designar mesmo assim?')
        .getByRole('button', { name: 'Cancelar' })
        .click();
      await modal(page, 'Designar mesmo assim?').waitFor({ state: 'detached' });
    }),
  ],
});
