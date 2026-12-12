import { emailOf } from '../_lib/access';
import { idOf, inviteAdmin, type PerSide } from '../_lib/invitations';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/**
 * Leaf `redeem-church-invitation.signed-in-as-invitee`: Lúcia, signed in,
 * opens the join link of a Church-only invitation and goes straight to the
 * signed-in review.
 */
export default defineJourney({
  persona: 'no-church',
  steps: [
    act('an admin invites Lúcia', async (context) => {
      await context.signIn('church-owner');
      invitations[context.side] = await inviteAdmin(
        context,
        emailOf('no-church'),
      );
      await context.signIn('no-church');
    }),
    act('open the join link from the e-mail', async (context) => {
      await context.open(
        `/invitations/church/${idOf(invitations, context.side)}`,
      );
      await context.page.waitForURL((url) => url.pathname.endsWith('/review'));
    }),
  ],
});
