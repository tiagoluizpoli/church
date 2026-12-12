import { modal, openBoard } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `publish-schedule.cancel`: "Cancelar" in "Publicar esta escala?" publishes nothing. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the asking board', (ctx) => openBoard(ctx, { cycle: 'asking' })),
    act('press Publicar escala', async ({ page }) => {
      await page.getByRole('button', { name: 'Publicar escala' }).click();
      await modal(page, 'Publicar esta escala?').waitFor();
    }),
    act('press Cancelar', async ({ page }) => {
      await modal(page, 'Publicar esta escala?')
        .getByRole('button', { name: 'Cancelar' })
        .click();
      await modal(page, 'Publicar esta escala?').waitFor({ state: 'detached' });
    }),
  ],
});
