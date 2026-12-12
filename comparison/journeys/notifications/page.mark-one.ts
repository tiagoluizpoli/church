import { waitForInbox } from '../_lib/notifications';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `notifications.page.mark-one`: "Marcar como lida" on one row; nothing opens (Natália). */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    navigate('/app/notifications', 'open the Notifications page'),
    act("open the newest unread row's actions", async ({ page }) => {
      await waitForInbox(page);
      await page
        .getByRole('button', { name: /^Ações de / })
        .first()
        .click();
    }),
    act('press Marcar como lida', async ({ page }) => {
      await page.getByRole('menuitem', { name: 'Marcar como lida' }).click();
      await page.getByRole('menu').waitFor({ state: 'detached' });
    }),
  ],
});
