import { emailOf, signInThroughForm } from '../_lib/access';
import { shiftPath } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `request-swap.signed-out`: a Shift link signs you in, then opens the Shift page. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    act("open Rafael Moura's Shift link", async (ctx) => {
      await ctx.open(await shiftPath(ctx, { name: 'Rafael Moura' }));
      await ctx.page.waitForURL((url) => url.pathname === '/login');
    }),
    act('sign in as Rafael Moura', async ({ page }) => {
      await signInThroughForm(page, emailOf('volunteer'));
      await page.waitForURL((url) =>
        url.pathname.startsWith('/app/my-schedule/'),
      );
      await page.getByRole('button', { name: 'Pedir troca' }).waitFor();
    }),
  ],
});
