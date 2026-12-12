import { fillInviteStep, openInvitations, sendInvite } from '../_shared/people';
import { defineJourney } from '@/journey';

/** Leaf `invite-to-church.ministry.no-role`: a Volunteer invitation without a Role. */
export default defineJourney({
  persona: 'ministry-admin',
  steps: [
    openInvitations(),
    fillInviteStep('fill the invitation', {
      email: 'joana.melo@convidados.test',
      ministry: 'Kids',
    }),
    sendInvite('Escolha pelo menos uma função para um convite de voluntário.'),
  ],
});
