import { emailOf } from '../_lib/access';
import { idOf, inviteToKids, type PerSide } from '../_lib/invitations';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/**
 * Leaf `redeem-church-invitation.signed-in-as-invitee-with-ministries`:
 * Lúcia, signed in, sees the join page; "Entre para revisar e aceitar"
 * opens the Ministry invitation review without signing in again.
 */
export default defineJourney({
  persona: 'no-church',
  steps: [
    act('an admin offers Kids to Lúcia', async (context) => {
      await context.signIn('church-owner');
      const { churchInvitation } = await inviteToKids(
        context,
        emailOf('no-church'),
      );
      invitations[context.side] = churchInvitation;
      await context.signIn('no-church');
    }),
    act('open the join link from the e-mail', async (context) => {
      await context.open(
        `/invitations/church/${idOf(invitations, context.side)}`,
      );
      await context.page
        .getByRole('button', { name: 'Enviar código' })
        .waitFor();
    }),
    act('press Entre para revisar e aceitar', async ({ page }) => {
      await page
        .getByRole('link', { name: 'Entre para revisar e aceitar' })
        .click();
      await page.waitForURL((url) =>
        url.pathname.startsWith('/app/invitations/ministry/'),
      );
    }),
  ],
});
