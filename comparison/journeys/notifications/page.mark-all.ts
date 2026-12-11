import { openBell, waitForInbox } from '../_lib/notifications';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `notifications.page.mark-all`: every row turns read, "Tudo lido", and the bell clears (Natália). */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    navigate('/app/notifications', 'open the Notifications page'),
    act('press Marcar todas como lidas', async ({ page }) => {
      await waitForInbox(page);
      await page
        .getByRole('button', { name: 'Marcar todas como lidas' })
        .click();
      await page.getByText('Tudo lido').first().waitFor();
    }),
    act('open the bell', ({ page }) => openBell(page)),
  ],
});
