import { askAvailability, modal, openBoard, sentCycle } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.suggest.empty-no-confirmed`: nobody answered yet, so there is nothing to suggest. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act("send a new Cycle and ask Projeção's availability", async (ctx) => {
      await sentCycle(ctx, { month: 'next-free' });
      await askAvailability(ctx, { ministry: 'Projeção', cycle: 'journey' });
      await openBoard(ctx, { ministry: 'Projeção', cycle: 'journey' });
    }),
    act('press Sugerir escalas', async ({ page }) => {
      await page.getByRole('button', { name: 'Sugerir escalas' }).click();
      await modal(page, 'Sugestão de escalas').waitFor();
    }),
  ],
});
