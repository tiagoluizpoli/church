import { waitForInbox } from '../_lib/notifications';
import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `notifications.page.cached`: the page stored the inbox on this device;
 * when the next read fails the stored rows still show, with no error.
 */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    navigate('/app/notifications', 'open the Notifications page'),
    act('the inbox read fails, and the page is reloaded', async ({ page }) => {
      await waitForInbox(page);
      await page.route(
        (url) =>
          url.pathname === '/api/v1/notifications' &&
          !url.searchParams.has('unread'),
        (route) => route.fulfill({ status: 500, json: { error: 'INTERNAL' } }),
      );
      await page.reload({ waitUntil: 'load' });
    }),
  ],
});
