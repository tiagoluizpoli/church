import {
  modal,
  openBoard,
  openRequestTag,
  toastCame,
  toastGone,
} from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `resolve-swap-request.keep.done`: "Manter Aline", and the undo window ends. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the published board', (ctx) =>
      openBoard(ctx, { cycle: 'published' }),
    ),
    act("open Aline Leal's request", ({ page }) =>
      openRequestTag(page, 'Aline Leal'),
    ),
    act('press Manter Aline', async ({ page }) => {
      await page.getByRole('button', { name: 'Manter Aline' }).click();
      await modal(page, 'Manter Aline na escala').waitFor();
    }),
    act('write a message and confirm', async ({ page }) => {
      const dialog = modal(page, 'Manter Aline na escala');
      await dialog.getByRole('textbox').fill('Conseguimos ajustar o horário.');
      await dialog
        .getByRole('button', { name: /^Manter/ })
        .last()
        .click();
      await toastCame(page, 'Aline Leal continua na escala.');
    }),
    wait('the undo window ends', ({ page }) =>
      toastGone(page, 'Aline Leal continua na escala.'),
    ),
  ],
});
