import { emailOf, signInThroughForm } from '../_lib/access';
import { idOf, inviteAdmin, type PerSide } from '../_lib/invitations';
import { act, defineJourney } from '@/journey';

/**
 * Leaf `sign-out.wrong-login-invitation`: an invitation for Lúcia opened while
 * signed in as the Volunteer says it was sent to another login; "Sair" leads
 * to sign-in, and signing in as Lúcia comes back to the invitation.
 */
const invitations: PerSide = {};

export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('an admin invites Lúcia', async (context) => {
      await context.signIn('church-owner');
      invitations[context.side] = await inviteAdmin(
        context,
        emailOf('no-church'),
      );
      await context.signIn('volunteer');
    }),
    act('open the invitation as the Volunteer', async (context) => {
      await context.open(
        `/app/invitations/church/${idOf(invitations, context.side)}/review`,
      );
      await context.page
        .getByText('Este convite foi enviado para outro login')
        .waitFor();
    }),
    act('press Sair', async ({ page }) => {
      await page.getByRole('button', { name: 'Sair' }).click();
      await page.waitForURL((url) => url.pathname === '/login');
    }),
    act('sign in as Lúcia', ({ page }) =>
      signInThroughForm(page, emailOf('no-church')),
    ),
  ],
});
