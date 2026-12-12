import { applySuggestion, modal, openBoard } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.suggest.empty-full`: every place is filled, so there is nothing to suggest. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act("fill Projeção's asking Schedule", async (ctx) => {
      await applySuggestion(ctx, { ministry: 'Projeção', cycle: 'asking' });
      await openBoard(ctx, { ministry: 'Projeção', cycle: 'asking' });
    }),
    act('press Sugerir escalas', async ({ page }) => {
      await page.getByRole('button', { name: 'Sugerir escalas' }).click();
      await modal(page, 'Sugestão de escalas').waitFor();
    }),
  ],
});
