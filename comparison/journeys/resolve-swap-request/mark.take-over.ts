import { openBoard, openRequestTag } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `resolve-swap-request.mark.take-over`: Otávio is looking at Patrícia's request; Natália presses "Assumir". */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    act('open the published board', (ctx) =>
      openBoard(ctx, { cycle: 'published' }),
    ),
    act("open Patrícia Cardoso's request", ({ page }) =>
      openRequestTag(page, 'Patrícia Cardoso'),
    ),
    act('press Assumir', async ({ page }) => {
      await page.getByRole('button', { name: 'Assumir' }).click();
      await page.getByRole('button', { name: 'Estou vendo' }).waitFor();
    }),
  ],
});
