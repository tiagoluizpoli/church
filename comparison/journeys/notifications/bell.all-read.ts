import { openBell } from '../_lib/notifications';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `notifications.bell.all-read`: nothing unread (Vitória), the bell opens on "Tudo lido". */
export default defineJourney({
  persona: 'member',
  steps: [
    navigate('/app', 'open Home'),
    act('open the bell', ({ page }) => openBell(page)),
    act('press Ver todas', async ({ page }) => {
      await page
        .getByRole('dialog')
        .getByRole('link', { name: 'Ver todas' })
        .click();
      await page.waitForURL((url) => url.pathname === '/app/notifications');
    }),
  ],
});
