import { fillInviteStep, openInvitations, sendInvite } from '../_shared/people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `invite-to-church.ministry.joins-expired-offer`: Fábio’s expired offer revives with a Kids invitation. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openInvitations(),
    fillInviteStep('fill the invitation', {
      email: 'fabio.lima@convidados.test',
      ministry: 'Kids',
      roles: ['Auxiliar'],
    }),
    sendInvite(/^Convite enviado para/),
    navigate('/app/people/invitations', 'look at Convites again'),
  ],
});
