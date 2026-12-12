import { emailOf, signInThroughForm } from '../_lib/access';
import { churchId } from '../_lib/churches';
import { act, defineJourney, navigate } from '@/journey';

/**
 * Leaf `switch-church.link.auto-select`: signed in but with no Church chosen
 * yet, a link naming Igreja Colheita makes it active and opens the page.
 */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/login'),
    act('sign in as the Church owner', ({ page }) =>
      signInThroughForm(page, emailOf('church-owner')),
    ),
    act(
      'open a link to Notificações naming Igreja Colheita',
      async (context) => {
        await context.open(
          `/app/notifications?church=${await churchId(context, 'igreja-colheita')}`,
        );
        await context.page.waitForURL(
          (url) => url.pathname === '/app/notifications',
        );
        await context.page
          .getByRole('heading', { name: 'Notificações', level: 1 })
          .waitFor();
      },
    ),
  ],
});
