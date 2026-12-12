import {
  openBoard,
  sendJourneyCycle,
  toastCame,
  toastGone,
} from '../_schedules';
import { act, defineJourney, navigate, wait } from '@/journey';

/** Leaf `assign-volunteers.add.while-preparing`: a placement before asking keeps the Schedule "A preparar". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('send a new Cycle', (ctx) =>
      sendJourneyCycle(ctx, { month: 'next-free' }),
    ),
    act("open Kids' board for it", (ctx) =>
      openBoard(ctx, { cycle: 'journey' }),
    ),
    act('press Adicionar on the first place', async ({ page }) => {
      await page.getByRole('button', { name: 'Adicionar' }).first().click();
      await page
        .getByRole('textbox', { name: 'Buscar voluntários', exact: true })
        .waitFor();
    }),
    act('pick Alice Viana', async ({ page }) => {
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^Alice Viana/ })
        .first()
        .click();
      await toastCame(page, 'Alice Viana foi escalado(a)');
    }),
    wait('the toast closes', ({ page }) =>
      toastGone(page, 'Alice Viana foi escalado(a)'),
    ),
    navigate('/app/schedules', 'open Escalas'),
  ],
});
