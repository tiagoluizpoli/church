import { openBoard, toastCame, toastGone } from '../_schedules';
import { act, defineJourney, navigate, wait } from '@/journey';

/** Leaf `assign-volunteers.add.while-asking`: the first placement while asking; Escalas keeps "Consultando". */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the asking board', (ctx) => openBoard(ctx, { cycle: 'asking' })),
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
