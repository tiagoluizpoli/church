import {
  modal,
  openBoard,
  openRequestTag,
  toastCame,
  toastGone,
} from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `resolve-swap-request.cover.undone`: "Desfazer" within the window puts the Volunteer back. */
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
    act('press Desfazer', async ({ page }) => {
      const toast = await toastCame(
        page,
        'Aline Leal saiu. A vaga ficou aberta.',
      );
      await toast.getByRole('button', { name: 'Desfazer' }).click();
      await toastGone(page, 'Aline Leal saiu. A vaga ficou aberta.');
      await page
        .getByRole('button', { name: /^Pedido de troca de Aline Leal/ })
        .first()
        .waitFor();
    }),
  ],
});
