import { emailOf, signInThroughForm } from '../_lib/access';
import { markEndedCycles } from '../_lib/schedules';
import { listLoaded } from './_list';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-schedules.signed-out`: sent to sign in, then back to the list. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    markEndedCycles('signed-out'),
    navigate('/app/schedules'),
    act('sign in as a Church admin', async ({ page }) => {
      await page.waitForURL((url) => url.pathname === '/login');
      await signInThroughForm(page, emailOf('church-admin'));
      await page.waitForURL((url) => url.pathname === '/app/schedules');
      await listLoaded(page);
    }),
  ],
});
