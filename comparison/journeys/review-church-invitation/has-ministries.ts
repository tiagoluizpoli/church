import { emailOf } from '../_lib/access';
import { idOf, inviteToKids, type PerSide } from '../_lib/invitations';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/** Leaf `review-church-invitation.has-ministries`: the review hands over to the Ministry review. */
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
    act('open the Church invitation review', async (context) => {
      await context.open(
        `/app/invitations/church/${idOf(invitations, context.side)}/review`,
      );
      await context.page.waitForURL((url) =>
        url.pathname.startsWith('/app/invitations/ministry/'),
      );
    }),
  ],
});
