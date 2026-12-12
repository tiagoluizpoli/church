import { askRafael, checkLoaded, liveTomorrow, openList } from './_setup';
import { act, defineJourney } from '@/journey';

/** Leaf `answer-availability.list.overdue`: Intercessão's Deadline passed yesterday; the row still opens to answer. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act(
      'Intercessão asks Rafael, due today, seen tomorrow',
      async (context) => {
        await askRafael(context, { ministry: 'Intercessão', deadlineDays: 0 });
        await liveTomorrow(context.page);
        await openList(context);
        await context.page
          .getByText(/Prazo passou/)
          .filter({ visible: true })
          .first()
          .waitFor();
      },
    ),
    act('open Responder Intercessão · Fevereiro 2027', async ({ page }) => {
      await page
        .getByRole('link', { name: 'Responder Intercessão · Fevereiro 2027' })
        .click();
      await checkLoaded(page, 'Intercessão · Fevereiro 2027');
      await page.getByRole('switch').first().waitFor();
    }),
  ],
});
