import {
  awayFromMinuteTurn,
  fillInviteStep,
  openInvitations,
  sendInvite,
} from '../_shared/people';
import { defineJourney, navigate, wait } from '@/journey';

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
    // The new row's expiry shows to the minute.
    wait('the clock is clear of the minute turn', () => awayFromMinuteTurn()),
    sendInvite(/^Convite enviado para/),
    navigate('/app/people/invitations', 'look at Convites again'),
  ],
});
