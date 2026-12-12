import { emailOf } from '../_lib/access';
import { idOf, inviteToKids, type PerSide } from '../_lib/invitations';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/**
 * Leaf `home.arrival.invitation-result`: after accepting Kids, Home says so in a
 * toast, once; a reload does not bring it back (#1604).
 */
export default defineJourney({
  persona: 'no-church',
  steps: [
    act('an admin offers Kids to Lúcia', async (context) => {
      await context.signIn('church-owner');
      invitations[context.side] = (
        await inviteToKids(context, emailOf('no-church'))
      ).ministryInvitation;
      await context.signIn('no-church');
    }),
    act('accept the invitation', async (context) => {
      await context.open(
        `/app/invitations/ministry/${idOf(invitations, context.side)}`,
      );
      await context.page.getByRole('button', { name: 'Aceitar' }).click();
      await context.page.waitForURL((url) => url.pathname === '/app');
      const joined = context.page.getByText('Você entrou em Kids').first();
      await joined.waitFor();
      await joined.waitFor({ state: 'detached' });
    }),
    act('reload the page', ({ page }) =>
      page.reload({ waitUntil: 'load' }).then(() => undefined),
    ),
  ],
});
