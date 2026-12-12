import { assignmentOf } from '../_lib/scheduling';
import { act, defineJourney } from '@/journey';

/** Leaf `my-schedule.shift.not-found`: Rafael opens Otávio's Shift; "Voltar para minha escala". */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act("open someone else's Shift", async (context) => {
      const other = await assignmentOf(context, {
        email: 'otavio.guimaraes@igreja-semente.test',
      });
      await context.open(`/app/my-schedule/${other.id}`);
    }),
    act('press Voltar para minha escala', async ({ page }) => {
      await page
        .getByRole('link', { name: 'Voltar para minha escala' })
        .or(page.getByRole('button', { name: 'Voltar para minha escala' }))
        .click();
      await page.waitForURL((url) => url.pathname === '/app/my-schedule');
    }),
  ],
});
