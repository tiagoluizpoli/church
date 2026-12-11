import { fillInviteStep, openInvitations, sendInvite } from '../_shared/people';
import { defineJourney, navigate } from '@/journey';

/** Leaf `invite-to-church.ministry.joins-pending-offer`: Bruna’s waiting offer takes a Recepção invitation too. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openInvitations(),
    fillInviteStep('fill the invitation', {
      email: 'bruna.campos@convidados.test',
      ministry: 'Recepção',
      roles: ['Recepcionista'],
    }),
    sendInvite(/^Convite enviado para/),
    navigate('/app/people/invitations', 'look at Convites again'),
  ],
});
