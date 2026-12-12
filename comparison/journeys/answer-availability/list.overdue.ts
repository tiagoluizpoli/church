import { askRafael, checkLoaded, openList } from './_setup';
import { act, defineJourney } from '@/journey';

/** Leaf `answer-availability.list.overdue`: Intercessão's Deadline passed yesterday; the row still opens to answer. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('Intercessão asks Rafael, due yesterday', async (context) => {
      await askRafael(context, { ministry: 'Intercessão', deadlineDays: -1 });
      await openList(context);
      await context.page
        .getByText(/^Prazo passou/)
        .first()
        .waitFor();
    }),
    act('open Responder Intercessão · Fevereiro 2027', async ({ page }) => {
      await page
        .getByRole('link', { name: 'Responder Intercessão · Fevereiro 2027' })
        .click();
      await checkLoaded(page, 'Intercessão · Fevereiro 2027');
      await page.getByRole('switch').first().waitFor();
    }),
  ],
});
