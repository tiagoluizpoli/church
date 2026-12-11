import { fillInviteStep, openInvitations, sendInvite } from '../_shared/people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `invite-to-church.admin.as-volunteer.new`: a Volunteer invitation to Kids, listed as Pendente. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openInvitations(),
    fillInviteStep('fill the invitation', {
      email: 'joana.melo@convidados.test',
      ministry: 'Kids',
      roles: ['Auxiliar'],
    }),
    sendInvite(/^Convite enviado para/),
    navigate('/app/people/invitations', 'look at Convites again'),
  ],
});
