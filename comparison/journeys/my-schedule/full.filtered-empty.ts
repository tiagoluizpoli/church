import { assignmentOf } from '../_lib/scheduling';
import { act, defineJourney } from '@/journey';

/** Leaf `my-schedule.full.filtered-empty`: a person nobody is; "Limpar filtros" brings it back (Rafael). */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act("open Kids's Janeiro 2027 Schedule", async (context) => {
      const next = await assignmentOf(context, {
        email: 'rafael.moura@igreja-semente.test',
      });
      await context.open(`/app/my-schedule/${next.ministryId}/${next.cycleId}`);
    }),
    act('search a person nobody is', async ({ page }) => {
      await page.getByRole('searchbox').first().fill('Zuleica');
      await page.getByText('Nada nesta escala com esses filtros.').waitFor();
    }),
    act('press Limpar filtros', async ({ page }) => {
      await page.getByRole('button', { name: 'Limpar filtros' }).click();
      await page
        .getByText('Nada nesta escala com esses filtros.')
        .waitFor({ state: 'detached' });
    }),
  ],
});
