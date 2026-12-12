import { assignmentOf } from '../_lib/scheduling';
import { act, defineJourney } from '@/journey';

/** Leaf `my-schedule.full.filtered`: "Só as minhas datas" keeps Rafael's dates of Kids · Janeiro 2027. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act("open Kids's Janeiro 2027 Schedule", async (context) => {
      const next = await assignmentOf(context, {
        email: 'rafael.moura@igreja-semente.test',
      });
      await context.open(`/app/my-schedule/${next.ministryId}/${next.cycleId}`);
    }),
    act('turn on Só as minhas datas', async ({ page }) => {
      await page.getByRole('button', { name: 'Só as minhas datas' }).click();
      await page.waitForURL((url) => url.search.length > 1);
    }),
  ],
});
