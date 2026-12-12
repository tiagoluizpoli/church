import { modal, openBoard, toastCame, toastGone } from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

const REFUSED = 'Escale pelo menos uma pessoa voluntária antes de publicar.';

/** Leaf `publish-schedule.no-assignments`: publishing with nobody placed is refused. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the asking board', (ctx) => openBoard(ctx, { cycle: 'asking' })),
    act('press Publicar escala', async ({ page }) => {
      await page.getByRole('button', { name: 'Publicar escala' }).click();
      await modal(page, 'Publicar esta escala?').waitFor();
    }),
    act('confirm Publicar escala', async ({ page }) => {
      await modal(page, 'Publicar esta escala?')
        .getByRole('button', { name: 'Publicar escala' })
        .click();
      await toastCame(page, REFUSED);
    }),
    wait('the toast closes', ({ page }) => toastGone(page, REFUSED)),
  ],
});
