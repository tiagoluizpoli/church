import { fillInviteStep, openInvitations, sendInvite } from '../_shared/people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `invite-to-church.ministry.new-person`: a leader invitation to someone new. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openInvitations(),
    fillInviteStep('fill the invitation', {
      email: 'joana.melo@convidados.test',
      as: 'Líder do ministério',
      ministry: 'Recepção',
    }),
    sendInvite(/^Convite enviado para/),
    navigate('/app/people/invitations', 'look at Convites again'),
  ],
});
