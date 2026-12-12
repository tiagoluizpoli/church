import { emailOf, signInThroughForm } from '../_lib/access';
import { schedulePath } from '../_lib/schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.signed-out`: sent to sign in, then back to the Schedule. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    act('open Kids Fevereiro 2027', async (context) => {
      await context.open(
        await schedulePath(context, {
          ministry: 'Kids',
          cycle: 'Fevereiro 2027',
        }),
      );
      await context.page.waitForURL((url) => url.pathname === '/login');
    }),
    act('sign in as the Kids leader', async ({ page }) => {
      await signInThroughForm(page, emailOf('leader'));
      await page
        .getByRole('heading', { level: 1, name: /Fevereiro 2027/ })
        .waitFor();
    }),
  ],
});
