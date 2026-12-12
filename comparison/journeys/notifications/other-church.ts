import { churchId } from '../_lib/churches';
import { openBell } from '../_lib/notifications';
import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `notifications.other-church`: Helena has one unread notification in
 * each Church; the bell and the page show only the Active Church's.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate(
      '/app/notifications',
      'open the Notifications page in Igreja Semente',
    ),
    act('open the bell', ({ page }) => openBell(page)),
    act('switch to Igreja Colheita', async (context) => {
      await context.api({
        method: 'POST',
        path: '/api/v1/active-church/select',
        body: { churchId: await churchId(context, 'igreja-colheita') },
      });
      await context.open('/app/notifications');
    }),
    act('open the bell in Igreja Colheita', ({ page }) => openBell(page)),
  ],
});
