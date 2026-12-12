import { emailOf, signInThroughForm } from '../_lib/access';
import { boardLoaded, boardPath } from '../_schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `assign-volunteers.open.signed-out`: the board's link signs you in, then opens the board. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    act('open the board link', async (ctx) => {
      await ctx.open(await boardPath(ctx, { cycle: 'asking' }));
      await ctx.page.waitForURL((url) => url.pathname === '/login');
    }),
    act('sign in as the Kids leader', async ({ page }) => {
      await signInThroughForm(page, emailOf('leader'));
      await page.waitForURL((url) => url.pathname.endsWith('/assign'));
      await boardLoaded(page);
    }),
  ],
});
