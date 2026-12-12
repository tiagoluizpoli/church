import { modal, openBoard } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.suggest.discard-confirm`: closing a changed review asks "Descartar esta revisão?". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act("open Projeção's asking board", (ctx) =>
      openBoard(ctx, { ministry: 'Projeção', cycle: 'asking' }),
    ),
    act('press Sugerir escalas', async ({ page }) => {
      await page.getByRole('button', { name: 'Sugerir escalas' }).click();
      await modal(page, 'Sugestão de escalas').waitFor();
    }),
    act('leave the first pick out', ({ page }) =>
      modal(page, 'Sugestão de escalas').getByRole('checkbox').first().click(),
    ),
    act('close the review', async ({ page }) => {
      await modal(page, 'Sugestão de escalas')
        .getByRole('button', { name: 'Fechar' })
        .click();
      await modal(page, 'Descartar esta revisão?').waitFor();
    }),
    act('press Continuar revisando', async ({ page }) => {
      await page.getByRole('button', { name: 'Continuar revisando' }).click();
      await modal(page, 'Descartar esta revisão?').waitFor({
        state: 'detached',
      });
    }),
    act('close the review again', async ({ page }) => {
      await modal(page, 'Sugestão de escalas')
        .getByRole('button', { name: 'Fechar' })
        .click();
      await modal(page, 'Descartar esta revisão?').waitFor();
    }),
    act('press Descartar', async ({ page }) => {
      await modal(page, 'Descartar esta revisão?')
        .getByRole('button', { name: 'Descartar' })
        .click();
      await modal(page, 'Sugestão de escalas').waitFor({ state: 'detached' });
    }),
  ],
});
