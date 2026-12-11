import { emailOf } from '../_lib/access';
import { idOf, inviteAdmin, type PerSide } from '../_lib/invitations';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/** Leaf `review-church-invitation.wrong-login`: the Volunteer opens Lúcia's invitation. */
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
    act('open the invitation', async (context) => {
      await context.open(
        `/app/invitations/church/${idOf(invitations, context.side)}/review`,
      );
      await context.page
        .getByText('Este convite foi enviado para outro login')
        .waitFor();
    }),
  ],
});
