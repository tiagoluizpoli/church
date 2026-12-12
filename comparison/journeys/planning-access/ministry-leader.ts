import { toastsGone } from '../_planning/helpers';
import { act, defineJourney } from '@/journey';

/** Leaf `planning-access.ministry-leader`: a Ministry leader opens Cycles and is sent Home. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    act('open Cycles', async ({ open, page }) => {
      await open('/app/cycles');
      await page.waitForURL((url) => !url.pathname.startsWith('/app/cycles'));
    }),
    toastsGone(),
    act('open Event templates', async ({ open, page }) => {
      await open('/app/event-templates');
      await page.waitForURL(
        (url) => !url.pathname.startsWith('/app/event-templates'),
      );
    }),
    toastsGone('the second toasts close'),
  ],
});
