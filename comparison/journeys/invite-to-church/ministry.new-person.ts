import {
  awayFromMinuteTurn,
  fillInviteStep,
  openInvitations,
  sendInvite,
} from '../_shared/people';
import { defineJourney, navigate, wait } from '@/journey';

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
    // The new row's expiry shows to the minute.
    wait('the clock is clear of the minute turn', () => awayFromMinuteTurn()),
    sendInvite(/^Convite enviado para/),
    navigate('/app/people/invitations', 'look at Convites again'),
  ],
});
