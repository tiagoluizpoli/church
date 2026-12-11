import { clickUnread, openBell } from '../_lib/notifications';
import { waitForOutbox } from '../_lib/scheduling';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `notifications.open.target-gone`: Natália was placed in someone's
 * spot; the owner then removes that Assignment, so the notice opens a Shift
 * that is gone.
 */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    act("the owner removes Natália's placed Assignment", async (context) => {
      await context.signIn('church-owner');
      const [row] = await context.query(
        `select n.data->>'assignmentId' as id from notification n
         join "user" u on u.id = n.user_id
         where u.email = 'natalia.viana@igreja-semente.test'
           and n.kind = 'swap_request_placed'`,
      );
      await context.api({
        method: 'DELETE',
        path: `/api/v1/assign/assignments/${row?.id}`,
      });
      await waitForOutbox(context);
      await context.signIn('ministry-admin');
      await context.open('/app');
    }),
    act('open the bell', ({ page }) => openBell(page)),
    act('click "Você vai substituir alguém"', async ({ page }) => {
      await clickUnread(page, 'Você vai substituir alguém');
      await page.waitForURL((url) =>
        url.pathname.startsWith('/app/my-schedule/'),
      );
    }),
  ],
});
