import { waitForInbox } from '../_lib/notifications';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `notifications.page.open`: the eye opens a row's target; back returns to the filtered list (Rafael). */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    navigate('/app/notifications', 'open the Notifications page'),
    act('turn on Só não lidas', async ({ page }) => {
      await waitForInbox(page);
      await page.getByRole('switch', { name: 'Só não lidas' }).click();
      await page.waitForURL((url) => url.searchParams.has('unread'));
      await waitForInbox(page);
    }),
    act('open the published Schedule with the eye', async ({ page }) => {
      await page
        .getByRole('button', { name: /^Ver Escala de Kids publicada/ })
        .first()
        .click();
      await page.waitForURL((url) => url.pathname === '/app/my-schedule');
    }),
    act('go back', async ({ page }) => {
      await page.goBack({ waitUntil: 'load' });
      await page.waitForURL((url) => url.pathname === '/app/notifications');
      await waitForInbox(page);
    }),
  ],
});
