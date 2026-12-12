import { openBoard, openRequestTag } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `resolve-swap-request.mark.clear`: Otávio presses "Estou vendo" again on Patrícia's request. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the published board', (ctx) =>
      openBoard(ctx, { cycle: 'published' }),
    ),
    act("open Patrícia Cardoso's request", ({ page }) =>
      openRequestTag(page, 'Patrícia Cardoso'),
    ),
    act('press Estou vendo', async ({ page }) => {
      await page.getByRole('button', { name: 'Estou vendo' }).click();
      await page.getByRole('button', { name: 'Vou ver' }).waitFor();
    }),
  ],
});
