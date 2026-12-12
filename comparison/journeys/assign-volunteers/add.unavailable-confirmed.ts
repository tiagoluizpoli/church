import {
  modal,
  openBoard,
  toastCame,
  toastGone,
  unavailableForFirstShift,
} from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

const who: Record<string, string> = {};

/** Leaf `assign-volunteers.add.unavailable-confirmed`: placing someone who is unavailable; after "Designar mesmo assim" they are placed, marked "Indisponível". */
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
    act('press Designar mesmo assim', async ({ page, side }) => {
      await modal(page, 'Designar mesmo assim?')
        .getByRole('button', { name: 'Designar mesmo assim', exact: true })
        .click();
      await toastCame(page, `${who[side]} foi escalado(a)`);
    }),
    wait('the toast closes', ({ page, side }) =>
      toastGone(page, `${who[side]} foi escalado(a)`),
    ),
  ],
});
