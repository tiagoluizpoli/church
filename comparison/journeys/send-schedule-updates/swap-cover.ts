import {
  modal,
  openBoard,
  openRequestTag,
  toastCame,
  toastGone,
} from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `send-schedule-updates.swap-cover`: covering a Swap request is never counted for "Enviar atualizações". */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the published board', (ctx) =>
      openBoard(ctx, { cycle: 'published' }),
    ),
    act("open Aline Leal's request", ({ page }) =>
      openRequestTag(page, 'Aline Leal'),
    ),
    act('press Trocar Aline', async ({ page }) => {
      await page.getByRole('button', { name: 'Trocar Aline' }).click();
      await page.getByRole('button', { name: 'Só tirar' }).waitFor();
    }),
    act('choose Só tirar', async ({ page }) => {
      await page.getByRole('button', { name: 'Só tirar' }).click();
      await modal(page, 'Trocar Aline').waitFor();
    }),
    act('press Confirmar troca', async ({ page }) => {
      await page.getByRole('button', { name: 'Confirmar troca' }).click();
      await toastCame(page, 'Aline Leal saiu. A vaga ficou aberta.');
    }),
    wait('the undo window ends', ({ page }) =>
      toastGone(page, 'Aline Leal saiu. A vaga ficou aberta.'),
    ),
  ],
});
