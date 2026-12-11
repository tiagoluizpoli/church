import { clickUnread, openBell } from '../_lib/notifications';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `notifications.open.availability`: Natália's unread reminder opens its availability request. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    navigate('/app', 'open Home'),
    act('open the bell', ({ page }) => openBell(page)),
    act('click the availability reminder', async ({ page }) => {
      await clickUnread(page, 'Lembrete: confirme sua disponibilidade');
      await page.waitForURL((url) =>
        url.pathname.startsWith('/app/availability'),
      );
    }),
    act('open the bell again', ({ page }) => openBell(page)),
  ],
});
