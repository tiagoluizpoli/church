import {
  applySuggestion,
  modal,
  openBoard,
  toastCame,
  toastGone,
} from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `publish-schedule.full`: every place filled; the dialog says so, then "Escala publicada". */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act("fill Projeção's asking Schedule", async (ctx) => {
      await applySuggestion(ctx, { ministry: 'Projeção', cycle: 'asking' });
      await openBoard(ctx, { ministry: 'Projeção', cycle: 'asking' });
    }),
    act('press Publicar escala', async ({ page }) => {
      await page.getByRole('button', { name: 'Publicar escala' }).click();
      await modal(page, 'Publicar esta escala?').waitFor();
    }),
    act('confirm Publicar escala', async ({ page }) => {
      await modal(page, 'Publicar esta escala?')
        .getByRole('button', { name: 'Publicar escala' })
        .click();
      await toastCame(page, 'Escala publicada');
    }),
    wait('the toast closes', ({ page }) => toastGone(page, 'Escala publicada')),
  ],
});
